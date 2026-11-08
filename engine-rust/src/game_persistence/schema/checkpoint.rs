use serde::{Deserialize, Serialize, Serializer, ser::SerializeSeq};
use std::collections::BTreeMap;
use std::rc::Rc;

use crate::atmosphere_state::AtmosphereStateBySpace;
use crate::game_cheat::CheatState;
use crate::game_time::GameTime;
use crate::job::Job;
use crate::runtime_item::RuntimeItem;

/// Only a TS-admitted, normalized State checkpoint may bootstrap this partial backend.
/// The exact checkpoint shape is admitted; gameplay invariants remain with their owners.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CheckpointState {
    pub time: GameTime,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub space_simulation_cursor: Option<u64>,
    pub entry_seen: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub current_playlist_uid: Option<String>,
    pub cheats: CheatState,
    pub current_space: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub previous_space: Option<String>,
    /// Lifecycle writes detach bindings while pinned snapshots retain their active definitions.
    pub space_uid_by_instance: Rc<BTreeMap<String, String>>,
    #[serde(serialize_with = "serialize_items")]
    pub items: Vec<RuntimeItem>,
    pub jobs: Vec<Job>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub atmosphere_by_space: Option<AtmosphereStateBySpace>,
}

/// Portable State excludes the live movement lease. RuntimeItem's own codec keeps it for
/// exact terminal snapshots; projecting here leaves the canonical Item untouched.
fn serialize_items<S: Serializer>(items: &[RuntimeItem], serializer: S) -> Result<S::Ok, S::Error> {
    let mut sequence = serializer.serialize_seq(Some(items.len()))?;
    for item in items {
        if item.movement_hold_id.is_some() {
            let mut portable = item.clone();
            portable.movement_hold_id = None;
            sequence.serialize_element(&portable)?;
        } else {
            sequence.serialize_element(item)?;
        }
    }
    sequence.end()
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Checkpoint {
    pub sequence: u64,
    pub state: CheckpointState,
}
