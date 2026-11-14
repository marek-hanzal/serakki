use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::rc::Rc;

use crate::cheat_item_failure::CheatCommand;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::GameEvent;
use crate::game_persistence::{Checkpoint, CheckpointState};
use crate::game_runtime::Runtime;
use crate::game_time::GameTime;
use crate::identity_replay_failure::IdentityReplayFailure;
use crate::item_location::BoardLocation;
use crate::item_reference::{BoardItemReference, ExactItemReference, ItemCommandReference};
use crate::production_job::start_line;
use crate::runtime_identity::{IdentityReplayReceipt, IdentityReplayStatus, RuntimeIdentity};
use crate::start_spec::StartSpec;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    op: String,
    payload: Value,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Enabled {
    enabled: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PlayerPreferences {
    simple_mode: bool,
    cheats: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Empty {}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WorldTime {
    time: f64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SimulationAdvance {
    steps: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Bootstrap {
    checkpoint: Checkpoint,
    preferences: PlayerPreferences,
    config: Value,
    revisions: BTreeMap<String, String>,
    seed: String,
    identity_namespace: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SessionSource {
    preferences: PlayerPreferences,
    config: Value,
    initial: SessionInitial,
    seed: String,
    identity_namespace: String,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
enum SessionInitial {
    New,
    Restore { state: Value },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ProductionRequest {
    origin: Value,
    owner_item_id: String,
    production_uid: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CancelRequest {
    origin: Value,
    owner_item_id: String,
    job_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CheatSpawnRequest {
    item_uid: String,
    origin: Option<BoardLocation>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CheatRemoveRequest {
    origin: Value,
    item: Value,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ShowSpaceRequest {
    space: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ResetRequest {
    space: String,
    space_uid: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RelocateRequest {
    item_id: String,
    location: BoardLocation,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ActivationRequest {
    origin: Value,
    item: BoardItemReference,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Outcome {
    Ok { result: Value },
    Error { error: EngineError },
}

#[derive(Serialize)]
pub struct Applied<'a> {
    #[serde(flatten)]
    pub checkpoint: &'a Checkpoint,
    pub outcome: Outcome,
    pub events: &'a [GameEvent],
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeIdentitySnapshot {
    pub revisions: BTreeMap<String, String>,
    pub item_holds: BTreeMap<String, String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordedApplied<'a> {
    #[serde(flatten)]
    pub applied: Applied<'a>,
    pub identity_replay: IdentityReplayReceipt,
    pub runtime_identity: RuntimeIdentitySnapshot,
}

/// Finite core-operation dispatcher. Worker admission, lifecycle and publication are not ported.
pub struct Engine {
    cheats_enabled: bool,
    runtime: Runtime,
    config: GameConfig,
    identity: RuntimeIdentity,
    coverage_lost: bool,
    start: Option<StartSpec>,
    bootstrap_receipt: Option<IdentityReplayReceipt>,
}

impl Engine {
    pub fn new(
        checkpoint: Checkpoint,
        config: GameConfig,
        seed: &str,
        identity: RuntimeIdentity,
        cheats_enabled: bool,
    ) -> Result<Self, EngineError> {
        if checkpoint
            .state
            .items
            .iter()
            .any(|item| item.revision.is_empty())
        {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Live Items need their exact initial revisions.",
            ));
        }
        Ok(Self {
            cheats_enabled,
            runtime: Runtime::for_engine(checkpoint, seed)?,
            config,
            identity,
            coverage_lost: false,
            start: None,
            bootstrap_receipt: None,
        })
    }

    pub fn from_bootstrap_json(source: &str) -> Result<Self, EngineError> {
        let mut bootstrap: Bootstrap = decode_captured_json(source)?;
        for index in 0..bootstrap.checkpoint.state.items.len() {
            let item = &bootstrap.checkpoint.state.items[index];
            let revision = bootstrap.revisions.remove(&item.id).ok_or_else(|| {
                EngineError::new(
                    ErrorKind::InvalidRuntime,
                    "Initial Item revision is missing.",
                )
            })?;
            Rc::make_mut(&mut bootstrap.checkpoint.state.items)[index].revision = revision;
        }
        if !bootstrap.revisions.is_empty() {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Initial revisions name absent Items.",
            ));
        }
        Self::new(
            bootstrap.checkpoint,
            GameConfig::from_value(bootstrap.config)?,
            &bootstrap.seed,
            RuntimeIdentity::new(&bootstrap.identity_namespace),
            bootstrap.preferences.cheats,
        )
    }

    pub fn checkpoint(&self) -> &Checkpoint {
        self.runtime.checkpoint()
    }

    /// The Worker supplies original requested data, never a normalized TS checkpoint.
    pub fn from_session_json(source: &str, identities: Vec<String>) -> Result<Self, EngineError> {
        let source: SessionSource = decode_captured_json(source)?;
        let start: StartSpec = decode(source.config["start"].clone())?;
        let config = GameConfig::from_value(source.config)?;
        let mut identity = RuntimeIdentity::new(&source.identity_namespace);
        identity.begin_replay(identities);
        let state = match source.initial {
            SessionInitial::New => crate::new_game_runtime::from_config(&start, &config),
            SessionInitial::Restore { state } => {
                crate::restore_state::from_state(state, &config, &mut identity)
            }
        };
        let receipt = identity.finish_replay();
        admit_replay(&receipt)?;
        let mut engine = Self::new(
            Checkpoint {
                sequence: 0,
                state: state?,
            },
            config,
            &source.seed,
            identity,
            source.preferences.cheats,
        )?;
        engine.start = Some(start);
        engine.bootstrap_receipt = Some(receipt);
        Ok(engine)
    }

    /// Initialization has one consumable receipt, before any ordinary command can advance it.
    pub fn take_bootstrap(&mut self) -> Result<RecordedApplied<'_>, EngineError> {
        let receipt = self.bootstrap_receipt.take().ok_or_else(|| {
            EngineError::new(
                ErrorKind::UnsupportedOperation,
                "Independent initialization has no unconsumed receipt.",
            )
        })?;
        if self.checkpoint().sequence != 0 {
            return Err(EngineError::new(
                ErrorKind::UnsupportedOperation,
                "Initialization receipt was requested after publication.",
            ));
        }
        Ok(RecordedApplied {
            identity_replay: receipt,
            runtime_identity: self.identity_snapshot(),
            applied: self.applied(
                0,
                Outcome::Ok {
                    result: json!({ "kind": "void" }),
                },
            ),
        })
    }

    fn identity_snapshot(&self) -> RuntimeIdentitySnapshot {
        RuntimeIdentitySnapshot {
            revisions: self
                .checkpoint()
                .state
                .items
                .iter()
                .map(|item| (item.id.clone(), item.revision.clone()))
                .collect(),
            item_holds: self
                .checkpoint()
                .state
                .items
                .iter()
                .filter_map(|item| {
                    item.item_hold_id
                        .as_ref()
                        .map(|hold| (item.id.clone(), hold.clone()))
                })
                .collect(),
        }
    }

    pub fn apply(&mut self, operation_json: &str) -> Applied<'_> {
        let sequence = self.checkpoint().sequence;
        let result = self.run(operation_json);
        let outcome = self.operation_outcome(result);
        self.applied(sequence, outcome)
    }

    /// Replay advances only this independent Rust predecessor. A tape mismatch abandons the
    /// entire native invocation, including any provisional commit, and terminates coverage.
    pub fn apply_recorded(
        &mut self,
        operation_json: &str,
        identities: Vec<String>,
    ) -> RecordedApplied<'_> {
        let before = self.runtime.clone();
        let sequence = before.checkpoint().sequence;
        self.identity.begin_replay(identities);
        let result = self.run(operation_json);
        let identity_replay = self.identity.finish_replay();
        let result = match admit_replay(&identity_replay) {
            Ok(()) => result,
            Err(error) => {
                self.runtime = before;
                Err(error)
            }
        };
        let outcome = self.operation_outcome(result);
        let runtime_identity = self.identity_snapshot();
        RecordedApplied {
            applied: self.applied(sequence, outcome),
            identity_replay,
            runtime_identity,
        }
    }

    fn operation_outcome(&mut self, result: Result<Value, EngineError>) -> Outcome {
        match result {
            Ok(result) => Outcome::Ok { result },
            Err(error) => {
                if matches!(&error.kind, ErrorKind::UnsupportedOperation)
                    || matches!(&error.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(), DomainError::IdentityReplay { .. }))
                {
                    self.coverage_lost = true;
                }
                Outcome::Error { error }
            }
        }
    }

    fn applied(&self, sequence: u64, outcome: Outcome) -> Applied<'_> {
        Applied {
            events: if self.checkpoint().sequence == sequence {
                &[]
            } else {
                self.runtime.events()
            },
            checkpoint: self.checkpoint(),
            outcome,
        }
    }

    fn run(&mut self, operation_json: &str) -> Result<Value, EngineError> {
        if self.coverage_lost {
            return Err(EngineError::new(
                ErrorKind::UnsupportedOperation,
                "Continuous parity ended at an unsupported operation; open a new checkpoint explicitly.",
            ));
        }
        let value: Value = decode_captured_json(operation_json)?;
        let request: Request = decode(value)?;
        self.dispatch(request)
    }

    fn dispatch(&mut self, request: Request) -> Result<Value, EngineError> {
        let recorded = self.identity.replay_active();
        let value = match request.op.as_str() {
            "session.preferences" => {
                let preferences: PlayerPreferences = decode(request.payload)?;
                let _ = preferences.simple_mode;
                self.cheats_enabled = preferences.cheats;
                self.runtime.transact(&self.config, |_, draft, _| {
                    draft.state.cheats.ever_enabled |= preferences.cheats;
                    Ok(())
                })?;
                if recorded { void_result() } else { json!({}) }
            }
            "game.acknowledgeEntry" => {
                let _: Empty = decode(request.payload)?;
                let changed = self.runtime.transact(&self.config, |before, draft, _| {
                    draft.state.entry_seen = true;
                    Ok(!before.entry_seen)
                })?;
                if recorded {
                    value_result(changed)
                } else {
                    json!({ "changed": changed })
                }
            }
            "cheat.setSpeedUp" => {
                let payload: Enabled = decode(request.payload)?;
                let cheats = self.runtime.transact(&self.config, |_, draft, _| {
                    draft.state.cheats.speed_up_gameplay = payload.enabled;
                    Ok(json!(draft.state.cheats))
                })?;
                if recorded {
                    value_result(cheats)
                } else {
                    cheats
                }
            }
            "cheat.setWorldTime" => {
                let payload: WorldTime = decode(request.payload)?;
                self.runtime.transact(&self.config, |_, draft, _| {
                    if !self.cheats_enabled {
                        return Err(EngineError::domain(
                            DomainError::CheatModeDisabled {
                                command: CheatCommand::SetTime,
                            },
                            "World time assignment requires Cheat mode.",
                        ));
                    }
                    draft.state.time = GameTime::try_from(payload.time)?;
                    Ok(())
                })?;
                if recorded {
                    void_result()
                } else {
                    json!({ "time": payload.time })
                }
            }
            "production.start" => {
                let payload: ProductionRequest = decode(request.payload)?;
                self.admit_origin(&payload.origin)?;
                let config = &self.config;
                let identity = &mut self.identity;
                let job = self.runtime.transact(config, |_, draft, _| {
                    start_line(
                        draft,
                        &payload.owner_item_id,
                        &payload.production_uid,
                        config,
                        identity,
                    )
                })?;
                if recorded {
                    value_result(job)
                } else {
                    json!({ "jobId": job.id, "ownerItemId": job.owner_item_id, "productionUid": job.production_uid })
                }
            }
            "production.cancelJob" => {
                let payload: CancelRequest = decode(request.payload)?;
                self.admit_origin(&payload.origin)?;
                let cancelled = self.runtime.transact(&self.config, |_, draft, _| {
                    crate::cancel_job::cancel(draft, &payload.owner_item_id, &payload.job_id)
                })?;
                let cancelled = matches!(cancelled, crate::cancel_job::Cancellation::Cancelled);
                if recorded {
                    value_result(cancelled)
                } else {
                    json!({ "cancelled": cancelled })
                }
            }
            "item.activate" => {
                let payload: ActivationRequest = decode(request.payload)?;
                self.admit_origin(&payload.origin)?;
                let config = &self.config;
                let identity = &mut self.identity;
                let job = self.runtime.transact(config, |_, draft, _| {
                    crate::start_action::start(draft, &payload.item, config, identity)
                })?;
                if recorded {
                    value_result(job)
                } else {
                    json!("accepted")
                }
            }
            "cheat.spawnItem" => {
                let payload: CheatSpawnRequest = decode(request.payload)?;
                let config = &self.config;
                let identity = &mut self.identity;
                let item = self.runtime.transact(config, |_, draft, _| {
                    crate::cheat_spawn::spawn(
                        draft,
                        &payload.item_uid,
                        payload.origin.as_ref(),
                        self.cheats_enabled,
                        config,
                        identity,
                    )
                })?;
                if recorded {
                    value_result(json!({ "spawn": [item.terminal_snapshot(config)?] }))
                } else {
                    json!({ "itemId": item.id, "itemUid": item.item_uid, "revision": item.revision, "location": item.location })
                }
            }
            "cheat.removeItem" => {
                let payload: CheatRemoveRequest = decode(request.payload)?;
                let reference = match payload.origin["kind"].as_str() {
                    Some("tool") => {
                        ItemCommandReference::Exact(decode::<ExactItemReference>(payload.item)?)
                    }
                    Some("board") if self.identity.replay_active() => {
                        ItemCommandReference::Semantic(decode::<BoardItemReference>(payload.item)?)
                    }
                    _ => {
                        return Err(EngineError::new(
                            ErrorKind::UnsupportedOperation,
                            "Cheat removal requires an admitted semantic reference or an exact tool reference.",
                        ));
                    }
                };
                let config = &self.config;
                let item = self.runtime.transact(config, |_, draft, _| {
                    crate::cheat_remove::remove(draft, &reference, config, self.cheats_enabled)
                })?;
                if recorded {
                    value_result(item.terminal_snapshot(config)?)
                } else {
                    json!({ "removed": true })
                }
            }
            "studio.relocateItem" => {
                let payload: RelocateRequest = decode(request.payload)?;
                let config = &self.config;
                let identity = &mut self.identity;
                let owner = self.runtime.transact(config, |_, draft, _| {
                    crate::drop_outcome::relocate_exact(
                        draft,
                        &payload.item_id,
                        &payload.location,
                        config,
                        identity,
                    )
                })?;
                let result = json!({ "itemId": owner.id, "itemUid": owner.item_uid, "previousLocation": owner.location, "location": payload.location });
                if recorded {
                    value_result(result)
                } else {
                    result
                }
            }
            "studio.showSpace" => {
                let payload: ShowSpaceRequest = decode(request.payload)?;
                let config = &self.config;
                let result = self.runtime.transact(config, |_, draft, _| {
                    let space_uid = draft
                        .state
                        .space_uid_by_instance
                        .get(&payload.space)
                        .ok_or_else(|| {
                            EngineError::blocked(
                                crate::outcome_result::OutcomeBlockReason::SpaceNotFound {
                                    space: Some(payload.space.clone()),
                                    space_uid: None,
                                },
                                "The runtime Space is not initialized.",
                            )
                        })?
                        .clone();
                    draft.state.current_space = payload.space.clone();
                    Ok(json!({ "space": payload.space, "spaceUid": space_uid }))
                })?;
                if recorded {
                    value_result(result)
                } else {
                    result
                }
            }
            "studio.resetSpace" => {
                let payload: ResetRequest = decode(request.payload)?;
                let config = &self.config;
                let identity = &mut self.identity;
                let runtime = self.runtime.transact(config, |_, draft, _| {
                    let facts = crate::space_reset::reset(
                        draft,
                        &payload.space,
                        &payload.space_uid,
                        None,
                        config,
                        identity,
                    )?;
                    draft.facts.extend(facts);
                    Ok(draft.state.clone())
                })?;
                if recorded {
                    value_result(runtime_result(&runtime, config)?)
                } else {
                    json!({ "space": payload.space, "spaceUid": payload.space_uid })
                }
            }
            "simulation.advance" => {
                let payload: SimulationAdvance = decode(request.payload)?;
                if !(1..=6000).contains(&payload.steps) {
                    return Err(EngineError::new(
                        ErrorKind::InvalidMessage,
                        "Explicit simulation advancement requires 1 to 6000 fixed steps.",
                    ));
                }
                let elapsed_ms = payload.steps * 100;
                let config = &self.config;
                let identity = &mut self.identity;
                self.runtime.transact_settled(config, |_, draft, _| {
                    crate::game_tick::replay(draft, elapsed_ms, config, identity)
                })?;
                if recorded {
                    void_result()
                } else {
                    json!({ "steps": payload.steps, "simulatedMs": elapsed_ms })
                }
            }
            "game.start" if recorded => {
                let _: Empty = decode(request.payload)?;
                let start = self.start.as_ref().ok_or_else(|| {
                    EngineError::new(
                        ErrorKind::UnsupportedOperation,
                        "A checkpoint-only engine has no independent startup request.",
                    )
                })?;
                let config = &self.config;
                let identity = &mut self.identity;
                let runtime = self.runtime.transact(config, |_, draft, _| {
                    crate::game_start::start(draft, start, config, identity)?;
                    Ok(draft.state.clone())
                })?;
                value_result(runtime_result(&runtime, config)?)
            }
            "interaction.hold" if recorded => {
                let reference = decode(request.payload)?;
                let identity = &mut self.identity;
                let held = self.runtime.transact(&self.config, |_, draft, _| {
                    crate::hold_item::hold(draft, &reference, identity)
                })?;
                value_result(held.into_wire_value())
            }
            "interaction.release" if recorded => {
                let hold = decode(request.payload)?;
                self.runtime.transact(&self.config, |_, draft, _| {
                    let _ = crate::release_item::release(draft, &hold);
                    Ok(())
                })?;
                void_result()
            }
            "interaction.drop" if recorded => {
                let command = decode(request.payload)?;
                let config = &self.config;
                let identity = &mut self.identity;
                let result = self.runtime.transact(config, |_, draft, _| {
                    crate::drop_item::drop(draft, &command, config, identity)
                })?;
                value_result(result)
            }
            "internal.applyReceive" if recorded => {
                let command = decode(request.payload)?;
                let config = &self.config;
                let identity = &mut self.identity;
                let result = self.runtime.transact(config, |before, draft, _| {
                    crate::apply_receive::apply_receive(draft, before, &command, config, identity)
                })?;
                value_result(result.into_wire_value(config)?)
            }
            _ => {
                return Err(EngineError::new(
                    ErrorKind::UnsupportedOperation,
                    format!("Rust does not implement {}.", request.op),
                ));
            }
        };
        Ok(if recorded {
            value
        } else {
            json!({ "op": request.op, "value": value })
        })
    }

    fn admit_origin(&self, origin: &Value) -> Result<(), EngineError> {
        if self.identity.replay_active() || *origin == json!({ "kind": "tool" }) {
            Ok(())
        } else {
            Err(EngineError::new(
                ErrorKind::UnsupportedOperation,
                "Only an already admitted recorded origin or tool core dispatch is ported.",
            ))
        }
    }
}

fn void_result() -> Value {
    json!({ "kind": "void" })
}

fn value_result(value: impl Serialize) -> Value {
    json!({ "kind": "value", "value": value })
}

/// Hydrated return values retain exact definition data, revisions and transient holds.
/// Capture the operation's own return candidate before commit navigation settlement.
fn runtime_result(state: &CheckpointState, config: &GameConfig) -> Result<Value, EngineError> {
    let mut value = serde_json::to_value(state).expect("Admitted Runtime fields serialize");
    value["items"] = Value::Array(
        state
            .items
            .iter()
            .map(|item| item.terminal_snapshot(config))
            .collect::<Result<_, _>>()?,
    );
    Ok(value)
}

fn admit_replay(receipt: &IdentityReplayReceipt) -> Result<(), EngineError> {
    let reason = match receipt.status {
        IdentityReplayStatus::Matched => return Ok(()),
        IdentityReplayStatus::Exhausted => IdentityReplayFailure::Exhausted {
            consumed: receipt.consumed,
            provided: receipt.provided,
        },
        IdentityReplayStatus::Unused => IdentityReplayFailure::Unused {
            consumed: receipt.consumed,
            provided: receipt.provided,
        },
    };
    Err(EngineError::domain(
        DomainError::IdentityReplay { reason },
        "Independent replay did not consume exactly the canonical invocation's identity entropy.",
    ))
}

/// TS admits authored Condition depth; serde's default transport budget is not a game rule.
/// Keep its complete syntax/trailing-data checks without introducing a second authored limit.
fn decode_captured_json<T: DeserializeOwned>(source: &str) -> Result<T, EngineError> {
    let invalid =
        |error: serde_json::Error| EngineError::new(ErrorKind::InvalidMessage, error.to_string());
    let mut reader = serde_json::Deserializer::from_str(source);
    reader.disable_recursion_limit();
    let decoded = T::deserialize(&mut reader).map_err(invalid)?;
    reader.end().map_err(invalid)?;
    Ok(decoded)
}

fn decode<T: DeserializeOwned>(payload: Value) -> Result<T, EngineError> {
    if !payload.is_object() {
        return Err(EngineError::new(
            ErrorKind::InvalidMessage,
            "Operations and their payloads must be JSON objects.",
        ));
    }
    serde_json::from_value(payload)
        .map_err(|error| EngineError::new(ErrorKind::InvalidMessage, error.to_string()))
}
