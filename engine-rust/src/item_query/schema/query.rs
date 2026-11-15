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
    Item { item_uid: u32 },
    Group { group_uid: u32 },
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Query {
    pub selector: Selector,
    pub distance: Distance,
}
