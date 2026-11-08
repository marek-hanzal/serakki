use serde::{Deserialize, Serialize};

/// One transient Item hold owner; a late release cannot revoke a successor's token.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemHold {
    pub item_id: String,
    pub hold_id: String,
}
