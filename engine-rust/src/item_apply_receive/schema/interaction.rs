use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::item_query::Selector;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum InteractionOn {
    Apply,
    Receive,
}

impl InteractionOn {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Apply => "apply",
            Self::Receive => "receive",
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct InteractionRule {
    pub uid: String,
    pub on: InteractionOn,
    pub selector: Selector,
    pub available: Option<String>,
    pub dragged: Option<Value>,
    pub receiver: Option<Value>,
}
