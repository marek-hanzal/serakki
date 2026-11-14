use std::collections::BTreeMap;
use std::ops::{Deref, DerefMut};
use std::rc::Rc;

use serde::{Deserialize, Serialize};

/// Saved phase and next-attempt ordinal for one exact authored Interval UID.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct IntervalState {
    pub remaining_ms: u64,
    pub pulse_sequence: u64,
}

/// Field-only Item copies retain one schedule object. A constructor or clock write
/// creates a distinct map even when its receipt values equal a retired map.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct ScheduleState(Rc<BTreeMap<String, IntervalState>>);

impl FromIterator<(String, IntervalState)> for ScheduleState {
    fn from_iter<T: IntoIterator<Item = (String, IntervalState)>>(entries: T) -> Self {
        Self(Rc::new(entries.into_iter().collect()))
    }
}

impl Deref for ScheduleState {
    type Target = BTreeMap<String, IntervalState>;

    fn deref(&self) -> &Self::Target {
        self.0.as_ref()
    }
}

impl DerefMut for ScheduleState {
    fn deref_mut(&mut self) -> &mut Self::Target {
        Rc::make_mut(&mut self.0)
    }
}

impl ScheduleState {
    pub(crate) fn shares_receipts(&self, other: &Self) -> bool {
        Rc::ptr_eq(&self.0, &other.0)
    }
}
