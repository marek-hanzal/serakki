use serde::{Deserialize, Deserializer, Serialize, Serializer, ser::SerializeSeq};
use std::collections::BTreeMap;
use std::rc::Rc;

use crate::atmosphere_state::{AtmosphereStateBySpace, deserialize_states};
use crate::game_cheat::CheatState;
use crate::game_time::GameTime;
use crate::job::Job;
use crate::runtime_item::RuntimeItem;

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
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub space_simulation_cursor: Option<u64>,
    pub entry_seen: bool,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub current_playlist_uid: Option<String>,
    pub cheats: CheatState,
    pub current_space: String,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub previous_space: Option<String>,
    /// Lifecycle writes detach bindings while pinned snapshots retain their active definitions.
    pub space_uid_by_instance: Rc<BTreeMap<String, String>>,
    /// Snapshots pin population order and values; actual Item writes detach the vector.
    #[serde(serialize_with = "serialize_items")]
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

/// Portable State excludes the live Item hold. RuntimeItem's own codec keeps it for
/// exact terminal snapshots; projecting here leaves the canonical Item untouched.
fn serialize_items<S: Serializer>(items: &[RuntimeItem], serializer: S) -> Result<S::Ok, S::Error> {
    let mut sequence = serializer.serialize_seq(Some(items.len()))?;
    for item in items {
        if item.item_hold_id.is_some() {
            let mut portable = item.clone();
            portable.item_hold_id = None;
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
