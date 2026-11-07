use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Saved phase and next-attempt ordinal for one exact authored Interval UID.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct IntervalState {
    pub remaining_ms: u64,
    pub pulse_sequence: u64,
}

pub type ScheduleState = BTreeMap<String, IntervalState>;
