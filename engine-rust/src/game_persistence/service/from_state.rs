use std::rc::Rc;

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

use crate::atmosphere_state::{AtmosphereStateBySpace, deserialize_states};
use crate::counter::CounterState;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_cheat::CheatState;
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_time::GameTime;
use crate::inventory_issue::InventoryIssueReason;
use crate::item_location::BoardLocation;
use crate::job::Job;
use crate::runtime_admission::assert_valid;
use crate::runtime_check_result::{RuntimeCheckIssue, RuntimeCheckResult, RuntimeIssuePathPart};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_record::RuntimeRecord;
use crate::schedule_state::ScheduleState;

/// Only omission selects None; explicit null must not erase an authored receipt.
fn deserialize_optional<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

fn deserialize_atmosphere_by_space<'de, D>(
    deserializer: D,
) -> Result<Option<AtmosphereStateBySpace>, D::Error>
where
    D: Deserializer<'de>,
{
    deserialize_states(deserializer).map(Some)
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SavedItem {
    id: String,
    item_uid: String,
    location: BoardLocation,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    counters: Option<RuntimeRecord<CounterState>>,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    inventories: Option<RuntimeRecord<String>>,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    schedule: Option<ScheduleState>,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    interaction_sequence: Option<u64>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SavedState {
    time: GameTime,
    #[serde(default)]
    entry_seen: bool,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    current_playlist_uid: Option<String>,
    cheats: CheatState,
    current_space: String,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    previous_space: Option<String>,
    space_uid_by_instance: RuntimeRecord<String>,
    items: Vec<SavedItem>,
    jobs: Vec<Job>,
    #[serde(
        default,
        deserialize_with = "deserialize_atmosphere_by_space",
        skip_serializing_if = "Option::is_none"
    )]
    atmosphere_by_space: Option<AtmosphereStateBySpace>,
}

fn invalid_state(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(ErrorKind::InvalidRuntime, error.to_string())
}

/// These are portable State scalars, not native gameplay invariants. Reject them
/// before resolving any Item or issuing revisions, as StateSchema does in TS.
fn admit_scalars(saved: &SavedState) -> Result<(), EngineError> {
    const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
    if saved.current_space.is_empty()
        || saved.previous_space.as_deref().is_some_and(str::is_empty)
        || saved
            .current_playlist_uid
            .as_deref()
            .is_some_and(str::is_empty)
        || saved
            .space_uid_by_instance
            .iter()
            .any(|(instance, uid)| instance.is_empty() || uid.is_empty())
    {
        return Err(invalid_state("Saved State identities must not be empty."));
    }
    for item in &saved.items {
        if item.id.is_empty() || item.item_uid.is_empty() || item.location.space.is_empty() {
            return Err(invalid_state("Saved Item identities must not be empty."));
        }
        if item.location.position.x > MAX_SAFE_INTEGER
            || item.location.position.y > MAX_SAFE_INTEGER
            || item
                .interaction_sequence
                .is_some_and(|value| value > MAX_SAFE_INTEGER)
        {
            return Err(invalid_state(
                "Saved Item integer scalars must be safe integers.",
            ));
        }
        if item
            .counters
            .as_ref()
            .is_some_and(|counters| counters.contains_key(""))
            || item.inventories.as_ref().is_some_and(|inventories| {
                inventories
                    .iter()
                    .any(|(uid, instance)| uid.is_empty() || instance.is_empty())
            })
        {
            return Err(invalid_state("Saved receipt identities must not be empty."));
        }
        if let Some(schedule) = &item.schedule
            && schedule.iter().any(|(uid, receipt)| {
                uid.is_empty()
                    || receipt.remaining_ms == 0
                    || receipt.remaining_ms > MAX_SAFE_INTEGER
                    || receipt.pulse_sequence > MAX_SAFE_INTEGER
            })
        {
            return Err(invalid_state(
                "Saved Interval receipts require nonempty UIDs and safe positive phases.",
            ));
        }
    }
    for job in &saved.jobs {
        if job.id.is_empty() || job.owner_item_id.is_empty() || job.production_uid.is_empty() {
            return Err(invalid_state("Saved Job identities must not be empty."));
        }
        if job.duration_ms > MAX_SAFE_INTEGER || job.remaining_ms > MAX_SAFE_INTEGER {
            return Err(invalid_state("Saved Job times must be safe integers."));
        }
    }
    Ok(())
}

/// Hydrates the requested portable State, never a normalized TS checkpoint. Definition
/// resolution precedes each fresh revision draw in saved Item order. Receipts and stable
/// ownership are retained exactly; no constructor, clock or Outcome runs here.
pub fn from_state(
    source: Value,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<CheckpointState, EngineError> {
    let mut saved: SavedState = serde_json::from_value(source).map_err(invalid_state)?;
    admit_scalars(&saved)?;
    // Jobs already passed their portable codec. Move their allocation into the snapshot
    // instead of serializing and decoding the paid population a second time.
    let jobs = std::mem::take(&mut saved.jobs);
    let mut state: CheckpointState = serde_json::from_value(
        serde_json::to_value(saved).expect("Portable State fields serialize"),
    )
    .map_err(invalid_state)?;
    state.jobs = Rc::new(jobs);
    for index in 0..state.items.len() {
        let item = &state.items[index];
        if !config.items.contains_key(&item.item_uid) {
            return Err(EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: None,
                    item_uid: Some(item.item_uid.clone()),
                },
                format!("Item {} is missing.", item.item_uid),
            ));
        }
        let revision = format!("revision:{}", identity.issue()?);
        Rc::make_mut(&mut state.items)[index].revision = revision;
    }
    assert_valid(&state, config)?;
    // Inventory destruction returns to this exact instance. Ordinary admission
    // retains precedence; this is the separate final restore invariant in TS.
    if !state
        .space_uid_by_instance
        .contains_key(&config.home_instance)
    {
        return Err(EngineError::domain(
            DomainError::RuntimeInvalid {
                result: RuntimeCheckResult {
                    issues: vec![RuntimeCheckIssue::Inventory {
                        item_id: None,
                        space: config.home_instance.clone(),
                        path: vec![
                            RuntimeIssuePathPart::Field("spaceUidByInstance".into()),
                            RuntimeIssuePathPart::Field(config.home_instance.clone()),
                        ],
                        reason: InventoryIssueReason::UninitializedInstance,
                    }],
                },
            },
            "The Game runtime is invalid.",
        ));
    }
    Ok(state)
}
