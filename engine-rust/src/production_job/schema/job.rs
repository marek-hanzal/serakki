use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Job {
    pub id: String,
    pub owner_item_id: String,
    pub production_uid: String,
    pub duration_ms: u64,
    pub remaining_ms: u64,
}
