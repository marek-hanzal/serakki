use serde::Deserialize;

use crate::item_location::BoardLocation;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BoardItemReference {
    pub item_id: String,
    pub item_uid: String,
    pub location: BoardLocation,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExactItemReference {
    pub item_id: String,
    pub revision: String,
}

pub enum ItemCommandReference {
    Semantic(BoardItemReference),
    Exact(ExactItemReference),
}
