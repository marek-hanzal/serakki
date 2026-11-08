use std::ops::{Deref, DerefMut};
use std::rc::Rc;

use serde::{Deserialize, Serialize};

/// Snapshot clones pin one paid Job; a later work credit detaches before changing it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Job(Rc<JobFields>);

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct JobFields {
    pub id: String,
    pub owner_item_id: String,
    pub production_uid: String,
    pub duration_ms: u64,
    pub remaining_ms: u64,
}

impl From<JobFields> for Job {
    fn from(fields: JobFields) -> Self {
        Self(Rc::new(fields))
    }
}

impl Job {
    /// Both handles pin the same immutable paid work; every mutation first detaches it.
    pub(crate) fn shares_fields(&self, other: &Self) -> bool {
        Rc::ptr_eq(&self.0, &other.0)
    }
}

impl Deref for Job {
    type Target = JobFields;

    fn deref(&self) -> &Self::Target {
        self.0.as_ref()
    }
}

impl DerefMut for Job {
    fn deref_mut(&mut self) -> &mut Self::Target {
        Rc::make_mut(&mut self.0)
    }
}
