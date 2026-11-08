use std::collections::{HashMap, HashSet};

use crate::atmosphere_validation;
use crate::board_geometry::BoardGeometry;
use crate::counter_validation;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::inventory_validation;
use crate::job_validation;
use crate::reaction_validation;
use crate::runtime_check_result::{RuntimeCheckIssue, RuntimeCheckResult};
use crate::schedule_validation;

const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

fn invalid_definition(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(ErrorKind::InvalidRuntime, error.to_string())
}

fn check_item_ids(state: &CheckpointState, issues: &mut Vec<RuntimeCheckIssue>) {
    let mut counts = HashMap::new();
    for item in &state.items {
        *counts.entry(item.id.as_str()).or_insert(0_usize) += 1;
    }
    let mut seen = HashSet::new();
    for item in &state.items {
        if counts[item.id.as_str()] > 1 && seen.insert(item.id.as_str()) {
            issues.push(RuntimeCheckIssue::DuplicateItemId {
                item_id: item.id.clone(),
            });
        }
    }
}

fn check_locations(
    state: &CheckpointState,
    config: &GameConfig,
    issues: &mut Vec<RuntimeCheckIssue>,
) -> Result<(), EngineError> {
    let mut groups = Vec::<Vec<usize>>::new();
    let mut by_location: HashMap<_, usize> = HashMap::new();
    for (index, item) in state.items.iter().enumerate() {
        let key = (
            &item.location.space,
            item.location.position.x,
            item.location.position.y,
        );
        if let Some(group) = by_location.get(&key) {
            groups[*group].push(index);
        } else {
            by_location.insert(key, groups.len());
            groups.push(vec![index]);
        }
    }
    for group in groups {
        if group.len() > 1 {
            issues.push(RuntimeCheckIssue::LocationOccupied {
                item_ids: group
                    .iter()
                    .map(|index| state.items[*index].id.clone())
                    .collect(),
                location: state.items[group[0]].location.clone(),
            });
        }
    }
    let mut geometry_by_space = HashMap::new();
    for item in &state.items {
        if !geometry_by_space.contains_key(&item.location.space) {
            let geometry: Option<BoardGeometry> = state
                .space_uid_by_instance
                .get(&item.location.space)
                .and_then(|uid| config.spaces.get(uid))
                .map(|source| serde_json::from_value(source.clone()).map_err(invalid_definition))
                .transpose()?;
            geometry_by_space.insert(item.location.space.clone(), geometry);
        }
        if geometry_by_space[&item.location.space]
            .as_ref()
            .is_some_and(|geometry| !geometry.is_cell(&item.location.position))
        {
            issues.push(RuntimeCheckIssue::LocationUnavailable {
                item_id: item.id.clone(),
                location: item.location.clone(),
            });
        }
    }
    Ok(())
}

/// Assemble exact domain checks in current checkRuntimeFx category order. The empty
/// fromConfig world bypasses admission until the separate start transaction initializes it.
pub fn assert_valid(state: &CheckpointState, config: &GameConfig) -> Result<(), EngineError> {
    let definitions: Vec<_> = state
        .items
        .iter()
        .map(|item| {
            config.items.get(&item.item_uid).ok_or_else(|| {
                EngineError::domain(
                    DomainError::ItemNotFound {
                        item_id: None,
                        item_uid: Some(item.item_uid.clone()),
                    },
                    format!("Item {} is missing.", item.item_uid),
                )
            })
        })
        .collect::<Result<_, EngineError>>()?;
    let mut result = RuntimeCheckResult { issues: Vec::new() };
    if state
        .space_simulation_cursor
        .is_some_and(|cursor| cursor > MAX_SAFE_INTEGER)
    {
        result.issues.push(RuntimeCheckIssue::SpaceSimulationCursor);
    }
    for (item, definition) in state.items.iter().zip(&definitions) {
        result
            .issues
            .extend(counter_validation::check(item, &definition.counters));
    }
    for (item, definition) in state.items.iter().zip(&definitions) {
        result
            .issues
            .extend(reaction_validation::check(item, definition)?);
    }
    result
        .issues
        .extend(atmosphere_validation::check(state, config));
    if let Some(uid) = &state.current_playlist_uid
        && !config.playlist_uids.contains(uid)
    {
        result
            .issues
            .push(RuntimeCheckIssue::CurrentPlaylistMissing {
                playlist_uid: uid.clone(),
            });
    }
    result
        .issues
        .extend(inventory_validation::check(state, config));
    check_item_ids(state, &mut result.issues);
    for (item, definition) in state.items.iter().zip(&definitions) {
        result
            .issues
            .extend(schedule_validation::check(item, definition)?);
    }
    result.issues.extend(job_validation::check(state, config)?);
    check_locations(state, config, &mut result.issues)?;
    if result.issues.is_empty() {
        Ok(())
    } else {
        Err(EngineError::domain(
            DomainError::RuntimeInvalid { result },
            "The Game runtime is invalid.",
        ))
    }
}
