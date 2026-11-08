use serde::Deserialize;

use crate::counter::CounterNumber;
use crate::item_query::Query;

#[derive(Clone, Debug, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Input {
    Materials {
        query: Query,
        quantity: u64,
    },
    Counter {
        counter_uid: String,
        cost: CounterNumber,
    },
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductionLine {
    pub uid: String,
    pub input: Vec<Input>,
    pub runtime_ms: u64,
    pub available: Option<String>,
    pub run_while: Option<String>,
    pub visible: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Production {
    pub lines: Vec<ProductionLine>,
    pub default_line_uid: Option<String>,
}
