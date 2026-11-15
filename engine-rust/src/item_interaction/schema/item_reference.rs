use serde::Deserialize;

use crate::item_location::BoardLocation;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BoardItemReference {
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub item_id: u64,
    #[serde(deserialize_with = "crate::game_config::deserialize_author_uid")]
    pub item_uid: u32,
    pub location: BoardLocation,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExactItemReference {
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub item_id: u64,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub revision: u64,
}

pub enum ItemCommandReference {
    Semantic(BoardItemReference),
    Exact(ExactItemReference),
}
