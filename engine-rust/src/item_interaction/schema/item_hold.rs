use serde::{Deserialize, Serialize};

/// One transient Item hold owner; a late release cannot revoke a successor's token.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemHold {
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub item_id: u64,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub hold_id: u64,
}
