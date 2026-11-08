use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::atmosphere_state::AtmosphereStateBySpace;
use crate::counter::CounterState;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_cheat::CheatState;
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_time::GameTime;
use crate::item_location::BoardLocation;
use crate::job::Job;
use crate::reaction_state::ReactionState;
use crate::runtime_admission::assert_valid;
use crate::runtime_identity::RuntimeIdentity;
use crate::schedule_state::ScheduleState;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SavedItem {
    id: String,
    item_uid: String,
    location: BoardLocation,
    #[serde(skip_serializing_if = "Option::is_none")]
    counters: Option<BTreeMap<String, CounterState>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    inventories: Option<BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    schedule: Option<ScheduleState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reactions: Option<BTreeMap<String, ReactionState>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reaction_sequence: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    interaction_sequence: Option<u64>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SavedState {
    time: GameTime,
    #[serde(skip_serializing_if = "Option::is_none")]
    space_simulation_cursor: Option<u64>,
    #[serde(default)]
    simple_mode: bool,
    #[serde(default)]
    entry_seen: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    current_playlist_uid: Option<String>,
    cheats: CheatState,
    current_space: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    previous_space: Option<String>,
    space_uid_by_instance: BTreeMap<String, String>,
    items: Vec<SavedItem>,
    jobs: Vec<Job>,
    #[serde(skip_serializing_if = "Option::is_none")]
    atmosphere_by_space: Option<AtmosphereStateBySpace>,
}

fn invalid_state(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(ErrorKind::InvalidRuntime, error.to_string())
}

/// Hydrates the requested portable State, never a normalized TS checkpoint. Definition
/// resolution precedes each fresh revision draw in saved Item order. Receipts and stable
/// ownership are retained exactly; no constructor, clock, Reaction or Outcome runs here.
pub fn from_state(
    source: Value,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<CheckpointState, EngineError> {
    let saved: SavedState = serde_json::from_value(source).map_err(invalid_state)?;
    let mut state: CheckpointState = serde_json::from_value(
        serde_json::to_value(saved).expect("Portable State fields serialize"),
    )
    .map_err(invalid_state)?;
    for item in &mut state.items {
        if !config.items.contains_key(&item.item_uid) {
            return Err(EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: None,
                    item_uid: Some(item.item_uid.clone()),
                },
                format!("Item {} is missing.", item.item_uid),
            ));
        }
        item.revision = format!("revision:{}", identity.issue()?);
    }
    assert_valid(&state, config)?;
    Ok(state)
}
