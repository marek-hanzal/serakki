use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::collections::BTreeMap;

use crate::engine_error::{EngineError, ErrorCode};
use crate::game_config::GameConfig;
use crate::game_event::GameEvent;
use crate::game_persistence::Checkpoint;
use crate::game_runtime::Runtime;
use crate::game_time::GameTime;
use crate::production_job::start_line;
use crate::runtime_identity::RuntimeIdentity;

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
                ErrorCode::InvalidRuntime,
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
                    ErrorCode::InvalidRuntime,
                    "Initial Item revision is missing.",
                )
            })?;
        }
        if !bootstrap.revisions.is_empty() {
            return Err(EngineError::new(
                ErrorCode::InvalidRuntime,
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
        let outcome = match self.run(operation_json) {
            Ok(result) => Outcome::Ok { result },
            Err(error) => {
                if error.code == ErrorCode::UnsupportedOperation {
                    self.coverage_lost = true;
                }
                Outcome::Error { error }
            }
        };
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
                ErrorCode::UnsupportedOperation,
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
                        return Err(EngineError::new(
                            ErrorCode::CheatsDisabled,
                            "World time assignment requires Cheat mode.",
                        ));
                    }
                    draft.state.time = GameTime::try_from(payload.time)?;
                    Ok(json!({ "time": payload.time }))
                })?
            }
            "production.start" => {
                let payload: ProductionRequest = decode(request.payload)?;
                if payload.origin != json!({ "kind": "tool" }) {
                    return Err(EngineError::new(
                        ErrorCode::UnsupportedOperation,
                        "Only tool-origin Production core dispatch is ported.",
                    ));
                }
                let Selection::Production { production_uid } = decode(payload.selection)? else {
                    return Err(EngineError::new(
                        ErrorCode::UnsupportedOperation,
                        "Default Production selection is not ported.",
                    ));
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
            "simulation.advance" => {
                let payload: SimulationAdvance = decode(request.payload)?;
                if !(1..=6000).contains(&payload.steps) {
                    return Err(EngineError::new(
                        ErrorCode::InvalidMessage,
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
                    ErrorCode::UnsupportedOperation,
                    format!("Rust does not implement {}.", request.op),
                ));
            }
        };
        Ok(json!({ "op": request.op, "value": value }))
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
                        ErrorCode::UnsupportedOperation,
                        "The experimental JSON adapter supports at most 127 nested containers; deeper admitted content is not yet ported.",
                    ));
                }
            }
            b'}' | b']' => depth = depth.saturating_sub(1),
            _ => {}
        }
    }
    serde_json::from_str(source)
        .map_err(|error| EngineError::new(ErrorCode::InvalidMessage, error.to_string()))
}

fn decode<T: DeserializeOwned>(payload: Value) -> Result<T, EngineError> {
    if !payload.is_object() {
        return Err(EngineError::new(
            ErrorCode::InvalidMessage,
            "Operations and their payloads must be JSON objects.",
        ));
    }
    serde_json::from_value(payload)
        .map_err(|error| EngineError::new(ErrorCode::InvalidMessage, error.to_string()))
}
