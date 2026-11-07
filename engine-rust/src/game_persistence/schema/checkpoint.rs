use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::game_cheat::CheatState;
use crate::game_time::GameTime;

/// Only a TS-admitted, normalized State checkpoint may bootstrap this partial backend.
/// Unported fields survive opaquely; this does not validate their gameplay invariants.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointState {
    pub time: GameTime,
    pub simple_mode: bool,
    pub entry_seen: bool,
    pub cheats: CheatState,
    #[serde(flatten)]
    unported: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Checkpoint {
    pub sequence: u64,
    pub state: CheckpointState,
}
