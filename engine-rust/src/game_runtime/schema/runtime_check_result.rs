use serde::Serialize;

use crate::counter_state_issue::CounterStateIssueReason;
use crate::inventory_issue::InventoryIssueReason;
use crate::item_location::BoardLocation;
use crate::job_time_issue::JobTimeIssueReason;
use crate::reaction_state_issue::ReactionStateIssueReason;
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
    #[serde(rename = "space:simulation-cursor")]
    SpaceSimulationCursor,
    #[serde(rename = "item:counter")]
    CounterState {
        item_id: String,
        counter_uid: String,
        reason: CounterStateIssueReason,
    },
    #[serde(rename = "item:reaction")]
    ReactionState {
        item_id: String,
        reaction_uid: String,
        reason: ReactionStateIssueReason,
    },
    #[serde(rename = "atmosphere:state")]
    AtmosphereState { space: String },
    #[serde(rename = "music:playlist-missing")]
    CurrentPlaylistMissing { playlist_uid: String },
    #[serde(rename = "space:inventory")]
    Inventory {
        #[serde(skip_serializing_if = "Option::is_none")]
        item_id: Option<String>,
        space: String,
        path: Vec<RuntimeIssuePathPart>,
        reason: InventoryIssueReason,
    },
    #[serde(rename = "item:id:duplicate")]
    DuplicateItemId { item_id: String },
    #[serde(rename = "item:schedule")]
    ItemSchedule {
        item_id: String,
        reason: ScheduleIssueReason,
    },
    #[serde(rename = "job:id:duplicate")]
    DuplicateJobId { job_id: String },
    #[serde(rename = "job:owner-missing")]
    JobOwnerMissing {
        job_id: String,
        owner_item_id: String,
    },
    #[serde(rename = "job:owner:multiple-active")]
    JobOwnerMultipleActive {
        owner_item_id: String,
        job_ids: Vec<String>,
    },
    #[serde(rename = "job:line-missing")]
    JobLineMissing {
        job_id: String,
        owner_item_id: String,
        production_uid: String,
    },
    #[serde(rename = "job:time-invalid")]
    JobTimeInvalid {
        job_id: String,
        duration_ms: u64,
        remaining_ms: u64,
        reason: JobTimeIssueReason,
    },
    #[serde(rename = "location:occupied")]
    LocationOccupied {
        item_ids: Vec<String>,
        location: BoardLocation,
    },
    #[serde(rename = "location:unavailable")]
    LocationUnavailable {
        item_id: String,
        location: BoardLocation,
    },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct RuntimeCheckResult {
    pub issues: Vec<RuntimeCheckIssue>,
}
