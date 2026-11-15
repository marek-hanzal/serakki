use crate::cheat_item_failure::CheatCommand;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::GameEvent;
use crate::game_persistence::Checkpoint;
use crate::game_runtime::Runtime;
use crate::game_time::GameTime;
use crate::item_location::BoardLocation;
use crate::item_reference::{BoardItemReference, ExactItemReference, ItemCommandReference};
use crate::production_job::start_line;
use serde::{Deserialize, Deserializer, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::time::Instant;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    op: String,
    payload: Value,
    #[serde(default)]
    measure: bool,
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
#[serde(deny_unknown_fields)]
struct SessionSource {
    preferences: PlayerPreferences,
    config: Value,
    initial: Value,
    #[serde(default, deserialize_with = "deserialize_present")]
    diagnostics: Option<Diagnostics>,
}
#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
enum ProfileLevel {
    Off,
    Aggregate,
    Trace,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Diagnostics {
    profile: ProfileLevel,
    #[serde(default, deserialize_with = "deserialize_present")]
    trace_capacity: Option<u64>,
}
fn deserialize_present<'de, D, T>(reader: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(reader).map(Some)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewInitial {
    random: [u32; 4],
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RestoreInitial {
    checkpoint: Value,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ProductionRequest {
    origin: Value,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    owner_item_id: u64,
    #[serde(deserialize_with = "crate::game_config::deserialize_author_uid")]
    production_uid: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CancelRequest {
    origin: Value,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    owner_item_id: u64,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    job_id: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CheatSpawnRequest {
    #[serde(deserialize_with = "crate::game_config::deserialize_author_uid")]
    item_uid: u32,
    origin: Option<BoardLocation>,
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
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    space: u64,
    #[serde(deserialize_with = "crate::game_config::deserialize_author_uid")]
    space_uid: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RelocateRequest {
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    item_id: u64,
    location: BoardLocation,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ActivationRequest {
    origin: Value,
    item: BoardItemReference,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(untagged, rename_all_fields = "camelCase")]
pub enum CommandValue {
    Void(()),
    Boolean(bool),
    Cheats(crate::game_cheat::CheatState),
    Job(crate::job::Job),
    Item(crate::runtime_item::RuntimeItem),
    Relocation {
        item_id: u64,
        item_uid: u32,
        previous_location: BoardLocation,
        location: BoardLocation,
    },
    Hold(Option<crate::item_hold::ItemHold>),
    Drop(crate::drop_result::DropResult),
    Interaction(crate::apply_receive::ApplyReceiveResult),
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Outcome {
    Ok { result: CommandValue },
    Error { error: EngineError },
}

/// A command borrows committed facts only; full portable projection is explicit.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Applied<'a> {
    pub sequence: u64,
    pub identity_cursor: u64,
    pub outcome: Outcome,
    pub events: &'a [GameEvent],
    #[serde(skip_serializing_if = "Option::is_none")]
    pub core_ms: Option<f64>,
}

pub struct Engine {
    cheats_enabled: bool,
    runtime: Runtime,
    config: GameConfig,
}

impl Engine {
    pub fn new(
        checkpoint: Checkpoint,
        config: GameConfig,
        cheats_enabled: bool,
    ) -> Result<Self, EngineError> {
        crate::runtime_admission::assert_checkpoint(&checkpoint, &config)?;
        Ok(Self {
            cheats_enabled,
            runtime: Runtime::for_engine(checkpoint)?,
            config,
        })
    }

    pub fn from_bytes(source: &[u8]) -> Result<Self, EngineError> {
        let input: SessionSource = decode_bytes(source)?;
        let _ = input.preferences.simple_mode;
        if let Some(options) = input.diagnostics {
            let _ = options.profile;
            if options
                .trace_capacity
                .is_some_and(|capacity| capacity > crate::runtime_identity::MAX_RUNTIME_ID)
            {
                return Err(invalid_message());
            }
        }
        let config = GameConfig::from_value(input.config).map_err(|_| {
            EngineError::new(
                ErrorKind::InvalidRuntime,
                "Invalid numeric functional Config.",
            )
        })?;
        let Value::Object(mut initial) = input.initial else {
            return Err(invalid_message());
        };
        let Some(Value::String(kind)) = initial.remove("kind") else {
            return Err(invalid_message());
        };
        // Decode the exact variant directly from JSON Value: serde's internally
        // tagged Content adapter cannot admit JSON string keys into numeric maps.
        let checkpoint = match kind.as_str() {
            "new" => {
                let initial: NewInitial = decode(Value::Object(initial))?;
                Checkpoint {
                    sequence: 0,
                    identity_cursor: 0,
                    random: initial.random,
                    state: crate::new_game_runtime::from_config(&config.start, &config)?,
                }
            }
            "restore" => {
                let initial: RestoreInitial = decode(Value::Object(initial))?;
                // The strict envelope is protocol admission; its complete world
                // belongs to checkpoint admission, including typed Counter bounds.
                serde_json::from_value(initial.checkpoint).map_err(|_| {
                    EngineError::new(ErrorKind::InvalidRuntime, "Invalid numeric checkpoint.")
                })?
            }
            _ => return Err(invalid_message()),
        };
        Self::new(checkpoint, config, input.preferences.cheats)
    }

    pub fn checkpoint(&self) -> &Checkpoint {
        self.runtime.checkpoint()
    }

    pub fn diagnostics(&self) -> Value {
        let state = &self.checkpoint().state;
        json!({ "backend": "rust", "sequence": self.checkpoint().sequence, "identityCursor": self.checkpoint().identity_cursor,
            "items": state.items.len(), "jobs": state.jobs.len(), "spaces": state.spaces.len() })
    }

    pub fn command(&mut self, source: &[u8]) -> Result<Applied<'_>, EngineError> {
        let sequence = self.checkpoint().sequence;
        let mut value = parse_bytes(source)?;
        normalize_numbers(&mut value);
        let request = decode::<Request>(value);
        let measured = request.as_ref().is_ok_and(|request| request.measure);
        let started = measured.then(Instant::now);
        let result = request.and_then(|request| self.dispatch(request));
        let core_ms = started.map(|started| started.elapsed().as_secs_f64() * 1000.0);
        Ok(Applied {
            sequence: self.checkpoint().sequence,
            identity_cursor: self.checkpoint().identity_cursor,
            outcome: match result {
                Ok(result) => Outcome::Ok { result },
                Err(error) => Outcome::Error { error },
            },
            events: if sequence == self.checkpoint().sequence {
                &[]
            } else {
                self.runtime.events()
            },
            core_ms,
        })
    }

    fn dispatch(&mut self, request: Request) -> Result<CommandValue, EngineError> {
        let config = &self.config;
        match request.op.as_str() {
            "session.preferences" => {
                let preferences: PlayerPreferences = decode(request.payload)?;
                let _ = preferences.simple_mode;
                self.cheats_enabled = preferences.cheats;
                self.runtime.transact(config, |_, draft, _, _| {
                    draft.state.cheats.ever_enabled |= preferences.cheats;
                    Ok(())
                })?;
                Ok(CommandValue::Void(()))
            }
            "game.acknowledgeEntry" => {
                let _: Empty = decode(request.payload)?;
                let changed = self.runtime.transact(config, |before, draft, _, _| {
                    draft.state.entry_seen = true;
                    Ok(!before.entry_seen)
                })?;
                Ok(CommandValue::Boolean(changed))
            }
            "cheat.setSpeedUp" => {
                let payload: Enabled = decode(request.payload)?;
                let cheats = self.runtime.transact(config, |_, draft, _, _| {
                    draft.state.cheats.speed_up_gameplay = payload.enabled;
                    Ok(draft.state.cheats.clone())
                })?;
                Ok(CommandValue::Cheats(cheats))
            }
            "cheat.setWorldTime" => {
                let payload: WorldTime = decode(request.payload)?;
                self.runtime.transact(config, |_, draft, _, _| {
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
                Ok(CommandValue::Void(()))
            }
            "production.start" => {
                let payload: ProductionRequest = decode(request.payload)?;
                admit_origin(&payload.origin)?;
                let job = self.runtime.transact(config, |_, draft, _, identity| {
                    start_line(
                        draft,
                        &payload.owner_item_id,
                        &payload.production_uid,
                        config,
                        identity,
                    )
                })?;
                Ok(CommandValue::Job(job))
            }
            "production.cancelJob" => {
                let payload: CancelRequest = decode(request.payload)?;
                admit_origin(&payload.origin)?;
                let cancelled = self.runtime.transact(config, |_, draft, _, _| {
                    crate::cancel_job::cancel(draft, &payload.owner_item_id, &payload.job_id)
                })?;
                Ok(CommandValue::Boolean(matches!(
                    cancelled,
                    crate::cancel_job::Cancellation::Cancelled
                )))
            }
            "item.activate" => {
                let payload: ActivationRequest = decode(request.payload)?;
                admit_origin(&payload.origin)?;
                let job = self.runtime.transact(config, |_, draft, _, identity| {
                    crate::start_action::start(draft, &payload.item, config, identity)
                })?;
                Ok(CommandValue::Job(job))
            }
            "cheat.spawnItem" => {
                let payload: CheatSpawnRequest = decode(request.payload)?;
                let item = self.runtime.transact(config, |_, draft, _, identity| {
                    crate::cheat_spawn::spawn(
                        draft,
                        &payload.item_uid,
                        payload.origin.as_ref(),
                        self.cheats_enabled,
                        config,
                        identity,
                    )
                })?;
                Ok(CommandValue::Item(item))
            }
            "cheat.removeItem" => {
                let payload: CheatRemoveRequest = decode(request.payload)?;
                let reference = match payload.origin["kind"].as_str() {
                    Some("tool") => {
                        ItemCommandReference::Exact(decode::<ExactItemReference>(payload.item)?)
                    }
                    Some("board") => {
                        ItemCommandReference::Semantic(decode::<BoardItemReference>(payload.item)?)
                    }
                    _ => return Err(invalid_message()),
                };
                let item = self.runtime.transact(config, |_, draft, _, _| {
                    crate::cheat_remove::remove(draft, &reference, config, self.cheats_enabled)
                })?;
                Ok(CommandValue::Item(item))
            }
            "studio.relocateItem" => {
                let payload: RelocateRequest = decode(request.payload)?;
                let owner = self.runtime.transact(config, |_, draft, _, identity| {
                    crate::drop_outcome::relocate_exact(
                        draft,
                        &payload.item_id,
                        &payload.location,
                        config,
                        identity,
                    )
                })?;
                Ok(CommandValue::Relocation {
                    item_id: owner.id,
                    item_uid: owner.item_uid,
                    previous_location: owner.location.clone(),
                    location: payload.location,
                })
            }
            "studio.resetSpace" => {
                let payload: ResetRequest = decode(request.payload)?;
                self.runtime.transact(config, |_, draft, _, identity| {
                    let facts = crate::space_reset::reset(
                        draft,
                        &payload.space,
                        &payload.space_uid,
                        config,
                        identity,
                    )?;
                    draft.facts.extend(facts);
                    Ok(())
                })?;
                Ok(CommandValue::Void(()))
            }
            "simulation.advance" => {
                let payload: SimulationAdvance = decode(request.payload)?;
                if payload.steps > 6000 {
                    return Err(invalid_message());
                }
                self.runtime
                    .transact_settled(config, |_, draft, random, identity| {
                        crate::game_tick::replay(
                            draft,
                            payload.steps * 100,
                            config,
                            identity,
                            random,
                        )
                    })?;
                Ok(CommandValue::Void(()))
            }
            "game.start" => {
                let _: Empty = decode(request.payload)?;
                self.runtime.transact(config, |_, draft, _, identity| {
                    crate::game_start::start(draft, &config.start, config, identity)
                })?;
                Ok(CommandValue::Void(()))
            }
            "interaction.hold" => {
                let reference = decode(request.payload)?;
                let held = self.runtime.transact(config, |_, draft, _, identity| {
                    crate::hold_item::hold(draft, &reference, identity)
                })?;
                Ok(CommandValue::Hold(match held {
                    crate::hold_item::HoldResult::Held(hold) => Some(hold),
                    crate::hold_item::HoldResult::Unavailable(_) => None,
                }))
            }
            "interaction.release" => {
                let hold = decode(request.payload)?;
                self.runtime.transact(config, |_, draft, _, _| {
                    let _ = crate::release_item::release(draft, &hold);
                    Ok(())
                })?;
                Ok(CommandValue::Void(()))
            }
            "interaction.drop" => {
                let command = decode(request.payload)?;
                let result = self
                    .runtime
                    .transact(config, |_, draft, random, identity| {
                        crate::drop_item::drop(draft, &command, config, identity, random)
                    })?;
                Ok(CommandValue::Drop(result))
            }
            "internal.applyReceive" => {
                let command = decode(request.payload)?;
                let result = self
                    .runtime
                    .transact(config, |before, draft, random, identity| {
                        crate::apply_receive::apply_receive(
                            draft, before, &command, config, identity, random,
                        )
                    })?;
                Ok(CommandValue::Interaction(result))
            }
            _ => Err(EngineError::new(
                ErrorKind::UnsupportedOperation,
                "Unsupported numeric native operation.",
            )),
        }
    }
}

fn admit_origin(origin: &Value) -> Result<(), EngineError> {
    if matches!(origin["kind"].as_str(), Some("tool" | "board")) {
        Ok(())
    } else {
        Err(invalid_message())
    }
}
fn invalid_message() -> EngineError {
    EngineError::new(ErrorKind::InvalidMessage, "Invalid numeric native input.")
}
/// JSON Number values have no integer/floating lexical distinction in JS. Normalize
/// only exact integral safe values before typed admission; Counter/GameTime retain
/// every fractional value for their own rounding and technical bounds.
#[expect(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "Only finite integral values within the safe integer range reach a cast; the sign branch selects the matching integer representation."
)]
fn normalize_numbers(value: &mut Value) {
    match value {
        Value::Number(number) if number.is_f64() => {
            if let Some(raw) = number.as_f64()
                && raw.is_finite()
                && raw.fract() == 0.0
                && raw.abs() <= 9_007_199_254_740_991.0
            {
                *number = if raw >= 0.0 {
                    serde_json::Number::from(raw as u64)
                } else {
                    serde_json::Number::from(raw as i64)
                };
            }
        }
        Value::Array(values) => {
            for value in values {
                normalize_numbers(value);
            }
        }
        Value::Object(values) => {
            for value in values.values_mut() {
                normalize_numbers(value);
            }
        }
        Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => (),
    }
}

fn admit_record(value: &Value, maximum: u64) -> Result<(), EngineError> {
    let Some(record) = value.as_object() else {
        return Ok(());
    };
    for key in record.keys() {
        if key.starts_with('0')
            || !key.bytes().all(|byte| byte.is_ascii_digit())
            || key
                .parse::<u64>()
                .ok()
                .is_none_or(|id| id == 0 || id > maximum)
        {
            return Err(invalid_message());
        }
    }
    Ok(())
}

// Record identity belongs to exact functional owners. Presentation metadata can
// independently name an object `items`, such as an Atmosphere lighting frame.
fn admit_session_records(value: &Value) -> Result<(), EngineError> {
    let author_max = u64::from(u32::MAX);
    admit_record(&value["config"]["items"], author_max)?;
    admit_record(&value["config"]["music"]["playlists"], author_max)?;
    let state = &value["initial"]["checkpoint"]["state"];
    if let Some(items) = state["items"].as_array() {
        for item in items {
            admit_record(&item["counters"], author_max)?;
            admit_record(&item["schedule"], author_max)?;
        }
    }
    admit_record(
        &state["atmosphereBySpace"],
        crate::runtime_identity::MAX_RUNTIME_ID,
    )
}

fn parse_bytes(source: &[u8]) -> Result<Value, EngineError> {
    let mut reader = serde_json::Deserializer::from_slice(source);
    reader.disable_recursion_limit();
    let value = Value::deserialize(&mut reader).map_err(|_| invalid_message())?;
    reader.end().map_err(|_| invalid_message())?;
    Ok(value)
}
fn decode_bytes<T: DeserializeOwned>(source: &[u8]) -> Result<T, EngineError> {
    let mut value = parse_bytes(source)?;
    admit_session_records(&value)?;
    normalize_numbers(&mut value);
    serde_json::from_value(value).map_err(|_| invalid_message())
}
fn decode<T: DeserializeOwned>(payload: Value) -> Result<T, EngineError> {
    if !payload.is_object() {
        return Err(invalid_message());
    }
    serde_json::from_value(payload).map_err(|_| invalid_message())
}
