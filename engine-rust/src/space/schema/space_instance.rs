use serde::{Deserialize, Serialize};

/// The sole inventory ownership record; reset changes only the active definition.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SpaceInstance {
    pub id: u64,
    pub owner_id: u64,
    pub creating_def: u32,
    pub active_def: u32,
}
