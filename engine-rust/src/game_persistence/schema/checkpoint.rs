use serde::{Deserialize, Deserializer, Serialize};
use std::rc::Rc;

use crate::atmosphere_state::{AtmosphereStateBySpace, deserialize_states};
use crate::game_cheat::CheatState;
use crate::game_time::GameTime;
use crate::job::Job;
use crate::runtime_item::RuntimeItem;
use crate::space_instance::SpaceInstance;

/// Only omission selects None; explicit null must not erase a checkpoint field.
fn deserialize_optional<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn deserialize_atmosphere_by_space<'de, D>(
    deserializer: D,
) -> Result<Option<Rc<AtmosphereStateBySpace>>, D::Error>
where
    D: Deserializer<'de>,
{
    deserialize_states(deserializer).map(|states| Some(Rc::new(states)))
}

/// Only a TS-admitted, normalized State checkpoint may bootstrap this partial backend.
/// The exact checkpoint shape is admitted; gameplay invariants remain with their owners.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CheckpointState {
    pub time: GameTime,
    pub entry_seen: bool,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub current_playlist_uid: Option<u32>,
    pub cheats: CheatState,
    pub current_space: u64,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub previous_space: Option<u64>,
    /// Lifecycle writes detach bindings while pinned snapshots retain their active definitions.
    pub spaces: Rc<Vec<SpaceInstance>>,
    /// Snapshots pin population order and values; actual Item writes detach the vector.
    pub items: Rc<Vec<RuntimeItem>>,
    /// Savepoints pin the ordered paid population; only an actual Job write detaches it.
    pub jobs: Rc<Vec<Job>>,
    /// Snapshots pin sparse overrides; actual room or front writes detach the map.
    #[serde(
        default,
        deserialize_with = "deserialize_atmosphere_by_space",
        skip_serializing_if = "Option::is_none"
    )]
    pub atmosphere_by_space: Option<Rc<AtmosphereStateBySpace>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[serde(rename_all = "camelCase")]
pub struct Checkpoint {
    pub sequence: u64,
    pub identity_cursor: u64,
    pub random: [u32; 4],
    pub state: CheckpointState,
}

impl CheckpointState {
    pub fn space(&self, id: &u64) -> Option<&SpaceInstance> {
        self.spaces.iter().find(|space| space.id == *id)
    }

    pub fn space_definition(&self, id: &u64) -> Option<&u32> {
        self.space(id).map(|space| &space.active_def)
    }

    pub fn contains_space(&self, id: &u64) -> bool {
        self.space(id).is_some()
    }

    pub fn find_space(&self, owner_id: u64, creating_def: u32) -> Option<&SpaceInstance> {
        self.spaces
            .iter()
            .find(|space| space.owner_id == owner_id && space.creating_def == creating_def)
    }
}
