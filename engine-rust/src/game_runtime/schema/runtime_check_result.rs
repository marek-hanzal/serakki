use serde::Serialize;

use crate::counter_state_issue::CounterStateIssueReason;
use crate::inventory_issue::InventoryIssueReason;
use crate::item_location::BoardLocation;
use crate::job_time_issue::JobTimeIssueReason;
use crate::schedule_issue::ScheduleIssueReason;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum RuntimeIssuePathPart {
    Field(String),
    Index(usize),
}

/// The current runtime invariant vocabulary. Diagnostics are data; admission never repairs
/// a saved receipt, discards an occupant or reinitializes an authored room to make it valid.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum RuntimeCheckIssue {
    #[serde(rename = "item:counter")]
    CounterState {
        item_id: u64,
        counter_uid: u32,
        reason: CounterStateIssueReason,
    },
    #[serde(rename = "atmosphere:state")]
    AtmosphereState { space: u64 },
    #[serde(rename = "music:playlist-missing")]
    CurrentPlaylistMissing { playlist_uid: u32 },
    #[serde(rename = "space:inventory")]
    Inventory {
        #[serde(skip_serializing_if = "Option::is_none")]
        item_id: Option<u64>,
        space: u64,
        path: Vec<RuntimeIssuePathPart>,
        reason: InventoryIssueReason,
    },
    #[serde(rename = "item:id:duplicate")]
    DuplicateItemId { item_id: u64 },
    #[serde(rename = "item:schedule")]
    ItemSchedule {
        item_id: u64,
        reason: ScheduleIssueReason,
    },
    #[serde(rename = "job:id:duplicate")]
    DuplicateJobId { job_id: u64 },
    #[serde(rename = "job:owner-missing")]
    JobOwnerMissing { job_id: u64, owner_item_id: u64 },
    #[serde(rename = "job:owner:multiple-active")]
    JobOwnerMultipleActive {
        owner_item_id: u64,
        job_ids: Vec<u64>,
    },
    #[serde(rename = "job:line-missing")]
    JobLineMissing {
        job_id: u64,
        owner_item_id: u64,
        production_uid: u32,
    },
    #[serde(rename = "job:time-invalid")]
    JobTimeInvalid {
        job_id: u64,
        duration_ms: u64,
        remaining_ms: u64,
        reason: JobTimeIssueReason,
    },
    #[serde(rename = "location:occupied")]
    LocationOccupied {
        item_ids: Vec<u64>,
        location: BoardLocation,
    },
    #[serde(rename = "location:unavailable")]
    LocationUnavailable {
        item_id: u64,
        location: BoardLocation,
    },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct RuntimeCheckResult {
    pub issues: Vec<RuntimeCheckIssue>,
}
