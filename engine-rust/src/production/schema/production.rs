use serde::Deserialize;

use crate::item_query::Query;
use crate::outcome_program::OutputTable;

#[derive(Clone, Debug, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Input {
    Materials { query: Query, quantity: u64 },
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductionLine {
    pub uid: u32,
    pub input: Vec<Input>,
    pub runtime_ms: u64,
    pub available: Option<u32>,
    pub run_while: Option<u32>,
    pub visible: Option<u32>,
    pub outcome: OutputTable,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Production {
    pub lines: Vec<ProductionLine>,
}
