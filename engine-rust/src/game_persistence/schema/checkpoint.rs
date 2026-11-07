use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeMap;

use crate::game_cheat::CheatState;
use crate::game_time::GameTime;
use crate::job::Job;
use crate::runtime_item::RuntimeItem;

/// Only a TS-admitted, normalized State checkpoint may bootstrap this partial backend.
/// Unported fields survive opaquely; this does not validate their gameplay invariants.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointState {
    pub time: GameTime,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub space_simulation_cursor: Option<u64>,
    pub simple_mode: bool,
    pub entry_seen: bool,
    pub cheats: CheatState,
    pub current_space: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub previous_space: Option<String>,
    pub space_uid_by_instance: BTreeMap<String, String>,
    pub items: Vec<RuntimeItem>,
    pub jobs: Vec<Job>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default_production_by_owner_item_id: Option<BTreeMap<String, Option<String>>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub atmosphere_by_space: Option<BTreeMap<String, Value>>,
    #[serde(flatten)]
    unported: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Checkpoint {
    pub sequence: u64,
    pub state: CheckpointState,
}
