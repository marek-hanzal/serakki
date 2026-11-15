use crate::outcome_program::OutputTable;
use serde::{Deserialize, Serialize};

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
    pub uid: u32,
    pub on: InteractionOn,
    pub selector: Selector,
    pub dragged: Option<InteractionBranch>,
    pub receiver: Option<InteractionBranch>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct InteractionBranch {
    pub available: Option<u32>,
    #[serde(flatten)]
    pub outcome: OutputTable,
}
