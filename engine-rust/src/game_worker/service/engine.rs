use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::collections::BTreeMap;

use crate::cheat_item_failure::CheatCommand;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::GameEvent;
use crate::game_persistence::Checkpoint;
use crate::game_runtime::Runtime;
use crate::game_time::GameTime;
use crate::identity_replay_failure::IdentityReplayFailure;
use crate::item_location::BoardLocation;
use crate::item_reference::{BoardItemReference, ExactItemReference, ItemCommandReference};
use crate::production_job::start_line;
use crate::runtime_identity::{IdentityReplayReceipt, IdentityReplayStatus, RuntimeIdentity};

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
    config: Value,
    revisions: BTreeMap<String, String>,
    seed: String,
    identity_namespace: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ProductionRequest {
    origin: Value,
    owner_item_id: String,
    selection: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct DefaultRequest {
    origin: Value,
    owner_item_id: String,
    production_uid: String,
    selected: bool,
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
    exact_location: Option<BoardLocation>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CheatRemoveRequest {
    origin: Value,
    item: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ResetRequest {
    space: String,
    space_uid: String,
}

#[derive(Deserialize)]
enum ActivationIntent {
    #[serde(rename = "primary")]
    Primary,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ActivationRequest {
    origin: Value,
    item: BoardItemReference,
    #[serde(rename = "intent")]
    _intent: ActivationIntent,
}

#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Selection {
    Production { production_uid: String },
    Default,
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
    pub events: Vec<GameEvent>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeIdentitySnapshot {
    pub revisions: BTreeMap<String, String>,
    pub movement_holds: BTreeMap<String, String>,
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
    runtime: Runtime,
    config: GameConfig,
    identity: RuntimeIdentity,
    coverage_lost: bool,
}

impl Engine {
    pub fn new(
        checkpoint: Checkpoint,
        config: GameConfig,
        seed: &str,
        identity: RuntimeIdentity,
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
            runtime: Runtime::new(checkpoint, seed)?,
            config,
            identity,
            coverage_lost: false,
        })
    }

    pub fn from_bootstrap_json(source: &str) -> Result<Self, EngineError> {
        let mut bootstrap: Bootstrap = decode_captured_json(source)?;
        for item in &mut bootstrap.checkpoint.state.items {
            item.revision = bootstrap.revisions.remove(&item.id).ok_or_else(|| {
                EngineError::new(
                    ErrorKind::InvalidRuntime,
                    "Initial Item revision is missing.",
                )
            })?;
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
        )
    }

    pub fn checkpoint(&self) -> &Checkpoint {
        self.runtime.checkpoint()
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
        let result = match identity_replay.status {
            IdentityReplayStatus::Matched => result,
            IdentityReplayStatus::Exhausted => {
                self.runtime = before;
                Err(EngineError::domain(
                    DomainError::IdentityReplay {
                        reason: IdentityReplayFailure::Exhausted {
                            consumed: identity_replay.consumed,
                            provided: identity_replay.provided,
                        },
                    },
                    "The canonical call's recorded identity entropy is exhausted.",
                ))
            }
            IdentityReplayStatus::Unused => {
                self.runtime = before;
                Err(EngineError::domain(
                    DomainError::IdentityReplay {
                        reason: IdentityReplayFailure::Unused {
                            consumed: identity_replay.consumed,
                            provided: identity_replay.provided,
                        },
                    },
                    "The Rust call left canonical identity entropy unused.",
                ))
            }
        };
        let outcome = self.operation_outcome(result);
        let runtime_identity = RuntimeIdentitySnapshot {
            revisions: self
                .checkpoint()
                .state
                .items
                .iter()
                .map(|item| (item.id.clone(), item.revision.clone()))
                .collect(),
            movement_holds: self
                .checkpoint()
                .state
                .items
                .iter()
                .filter_map(|item| {
                    item.movement_hold_id
                        .as_ref()
                        .map(|hold| (item.id.clone(), hold.clone()))
                })
                .collect(),
        };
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
                Vec::new()
            } else {
                self.runtime.events().to_vec()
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
        let value = match request.op.as_str() {
            "game.setSimpleMode" => {
                let payload: Enabled = decode(request.payload)?;
                self.runtime.transact(|_, draft, _| {
                    draft.state.simple_mode = payload.enabled;
                    Ok(json!({ "enabled": payload.enabled }))
                })?
            }
            "game.acknowledgeEntry" => {
                let _: Empty = decode(request.payload)?;
                self.runtime.transact(|before, draft, _| {
                    draft.state.entry_seen = true;
                    Ok(json!({ "changed": !before.entry_seen }))
                })?
            }
            "cheat.setEnabled" => {
                let payload: Enabled = decode(request.payload)?;
                self.runtime.transact(|_, draft, _| {
                    if draft.state.cheats.enabled != payload.enabled {
                        draft.state.cheats.enabled = payload.enabled;
                        draft.state.cheats.ever_enabled |= payload.enabled;
                    }
                    Ok(json!(draft.state.cheats))
                })?
            }
            "cheat.setSpeedUp" => {
                let payload: Enabled = decode(request.payload)?;
                self.runtime.transact(|_, draft, _| {
                    draft.state.cheats.speed_up_gameplay = payload.enabled;
                    Ok(json!(draft.state.cheats))
                })?
            }
            "cheat.setWorldTime" => {
                let payload: WorldTime = decode(request.payload)?;
                self.runtime.transact(|before, draft, _| {
                    if !before.cheats.enabled {
                        return Err(EngineError::domain(
                            DomainError::CheatModeDisabled {
                                command: CheatCommand::SetTime,
                            },
                            "World time assignment requires Cheat mode.",
                        ));
                    }
                    draft.state.time = GameTime::try_from(payload.time)?;
                    Ok(json!({ "time": payload.time }))
                })?
            }
            "production.start" => {
                let payload: ProductionRequest = decode(request.payload)?;
                self.admit_origin(&payload.origin)?;
                let production_uid = match decode(payload.selection)? {
                    Selection::Production { production_uid } => production_uid,
                    Selection::Default => {
                        let owner = self
                            .checkpoint()
                            .state
                            .items
                            .iter()
                            .find(|item| item.id == payload.owner_item_id)
                            .ok_or_else(|| {
                                EngineError::domain(
                                    DomainError::ItemNotFound {
                                        item_id: Some(payload.owner_item_id.clone()),
                                        item_uid: None,
                                    },
                                    "Production owner is missing.",
                                )
                            })?;
                        crate::default_line::read_default(
                            &self.config,
                            &self.checkpoint().state,
                            owner,
                        )?
                        .uid
                        .clone()
                    }
                };
                let config = &self.config;
                let identity = &mut self.identity;
                let job = self.runtime.transact(|_, draft, _| {
                    start_line(
                        draft,
                        &payload.owner_item_id,
                        &production_uid,
                        config,
                        identity,
                    )
                })?;
                json!({ "jobId": job.id, "ownerItemId": job.owner_item_id, "productionUid": job.production_uid })
            }
            "production.setDefault" => {
                let payload: DefaultRequest = decode(request.payload)?;
                self.admit_origin(&payload.origin)?;
                let config = &self.config;
                let selection = self.runtime.transact(|_, draft, _| {
                    crate::default_line::set_default(
                        draft,
                        &payload.owner_item_id,
                        &payload.production_uid,
                        payload.selected,
                        config,
                    )
                })?;
                json!({ "selectedProductionUid": selection.production_uid })
            }
            "production.cancelJob" => {
                let payload: CancelRequest = decode(request.payload)?;
                self.admit_origin(&payload.origin)?;
                let cancelled = self.runtime.transact(|_, draft, _| {
                    Ok(crate::cancel_job::cancel(
                        draft,
                        &payload.owner_item_id,
                        &payload.job_id,
                    ))
                })?;
                json!({ "cancelled": matches!(cancelled, crate::cancel_job::Cancellation::Cancelled) })
            }
            "item.activate" => {
                let payload: ActivationRequest = decode(request.payload)?;
                self.admit_origin(&payload.origin)?;
                let config = &self.config;
                let identity = &mut self.identity;
                self.runtime.transact(|_, draft, _| {
                    crate::start_default::start(draft, &payload.item, config, identity)
                })?;
                json!("accepted")
            }
            "cheat.spawnItem" => {
                let payload: CheatSpawnRequest = decode(request.payload)?;
                let config = &self.config;
                let identity = &mut self.identity;
                let item = self.runtime.transact(|_, draft, _| {
                    crate::cheat_spawn::spawn(
                        draft,
                        &payload.item_uid,
                        payload.exact_location.as_ref(),
                        config,
                        identity,
                    )
                })?;
                json!({ "itemId": item.id, "itemUid": item.item_uid, "revision": item.revision, "location": item.location })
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
                self.runtime.transact(|_, draft, _| {
                    crate::cheat_remove::remove(draft, &reference, config)
                })?;
                json!({ "removed": true })
            }
            "studio.resetSpace" => {
                let payload: ResetRequest = decode(request.payload)?;
                let config = &self.config;
                let identity = &mut self.identity;
                self.runtime.transact(|_, draft, _| {
                    let facts = crate::space_reset::reset(
                        draft,
                        &payload.space,
                        &payload.space_uid,
                        None,
                        config,
                        identity,
                    )?;
                    draft.facts.extend(facts);
                    Ok(())
                })?;
                json!({ "space": payload.space, "spaceUid": payload.space_uid })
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
                self.runtime.transact_settled(|_, draft, _| {
                    crate::game_tick::replay(draft, elapsed_ms, config, identity)
                })?;
                json!({ "steps": payload.steps, "simulatedMs": elapsed_ms })
            }
            _ => {
                return Err(EngineError::new(
                    ErrorKind::UnsupportedOperation,
                    format!("Rust does not implement {}.", request.op),
                ));
            }
        };
        Ok(json!({ "op": request.op, "value": value }))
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

/// This partial adapter stops coverage before serde's container budget can mislabel valid Config.
/// Quoted/escaped delimiters are data; this scan does not replace JSON syntax validation.
fn decode_captured_json<T: DeserializeOwned>(source: &str) -> Result<T, EngineError> {
    let mut depth = 0usize;
    let mut quoted = false;
    let mut escaped = false;
    for byte in source.bytes() {
        if quoted {
            if escaped {
                escaped = false;
            } else {
                match byte {
                    b'\\' => escaped = true,
                    b'"' => quoted = false,
                    _ => {}
                }
            }
            continue;
        }
        match byte {
            b'"' => quoted = true,
            b'{' | b'[' => {
                depth += 1;
                if depth >= 128 {
                    return Err(EngineError::new(
                        ErrorKind::UnsupportedOperation,
                        "The experimental JSON adapter supports at most 127 nested containers; deeper admitted content is not yet ported.",
                    ));
                }
            }
            b'}' | b']' => depth = depth.saturating_sub(1),
            _ => {}
        }
    }
    serde_json::from_str(source)
        .map_err(|error| EngineError::new(ErrorKind::InvalidMessage, error.to_string()))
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
