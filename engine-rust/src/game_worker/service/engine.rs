use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};

use crate::engine_error::{EngineError, ErrorCode};
use crate::game_persistence::Checkpoint;
use crate::game_runtime::Runtime;
use crate::game_time::GameTime;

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
}

/// Finite core-operation dispatcher. Worker admission, lifecycle and publication are not ported.
pub struct Engine {
    runtime: Runtime,
    coverage_lost: bool,
}

impl Engine {
    pub fn new(checkpoint: Checkpoint, seed: &str) -> Result<Self, EngineError> {
        Ok(Self {
            runtime: Runtime::new(checkpoint, seed)?,
            coverage_lost: false,
        })
    }

    pub fn checkpoint(&self) -> &Checkpoint {
        self.runtime.checkpoint()
    }

    pub fn apply(&mut self, operation_json: &str) -> Applied<'_> {
        let outcome = match self.run(operation_json) {
            Ok(result) => Outcome::Ok { result },
            Err(error) => Outcome::Error { error },
        };
        Applied {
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
        let value: Value = serde_json::from_str(operation_json)
            .map_err(|error| EngineError::new(ErrorCode::InvalidMessage, error.to_string()))?;
        let request: Request = decode(value)?;
        let value = match request.op.as_str() {
            "game.setSimpleMode" => {
                let payload: Enabled = decode(request.payload)?;
                self.runtime.transact(|_, draft, _| {
                    draft.simple_mode = payload.enabled;
                    Ok(json!({ "enabled": payload.enabled }))
                })?
            }
            "game.acknowledgeEntry" => {
                let _: Empty = decode(request.payload)?;
                self.runtime.transact(|before, draft, _| {
                    draft.entry_seen = true;
                    Ok(json!({ "changed": !before.entry_seen }))
                })?
            }
            "cheat.setEnabled" => {
                let payload: Enabled = decode(request.payload)?;
                self.runtime.transact(|_, draft, _| {
                    if draft.cheats.enabled != payload.enabled {
                        draft.cheats.enabled = payload.enabled;
                        draft.cheats.ever_enabled |= payload.enabled;
                    }
                    Ok(json!(draft.cheats))
                })?
            }
            "cheat.setSpeedUp" => {
                let payload: Enabled = decode(request.payload)?;
                self.runtime.transact(|_, draft, _| {
                    draft.cheats.speed_up_gameplay = payload.enabled;
                    Ok(json!(draft.cheats))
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
                    draft.time = GameTime::try_from(payload.time)?;
                    Ok(json!({ "time": payload.time }))
                })?
            }
            _ => {
                self.coverage_lost = true;
                return Err(EngineError::new(
                    ErrorCode::UnsupportedOperation,
                    format!("Rust does not implement {}.", request.op),
                ));
            }
        };
        Ok(json!({ "op": request.op, "value": value }))
    }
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
