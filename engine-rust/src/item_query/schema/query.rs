use serde::Deserialize;

use crate::item_location::Distance;

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Selector {
    Any,
    Item { item_uid: String },
    Group { group_uid: String },
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub selector: Selector,
    pub distance: Distance,
}
