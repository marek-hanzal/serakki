use std::collections::{BTreeMap, HashMap, HashSet, hash_map::Entry};
use std::rc::Rc;

use crate::atmosphere_validation;
use crate::counter_validation;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::{Checkpoint, CheckpointState};
use crate::game_runtime::ItemPopulation;
use crate::inventory_validation;
use crate::job::Job;
use crate::job_validation;
use crate::runtime_check_result::{RuntimeCheckIssue, RuntimeCheckResult};
use crate::runtime_item::RuntimeItem;
use crate::schedule_validation;

fn check_item_ids(state: &CheckpointState, issues: &mut Vec<RuntimeCheckIssue>) {
    let mut counts = HashMap::with_capacity(state.items.len());
    for item in state.items.iter() {
        *counts.entry(&item.id).or_insert(0_usize) += 1;
    }
    let mut seen = HashSet::new();
    for item in state.items.iter() {
        if counts[&item.id] > 1 && seen.insert(&item.id) {
            issues.push(RuntimeCheckIssue::DuplicateItemId { item_id: item.id });
        }
    }
}

fn check_locations(
    state: &CheckpointState,
    config: &GameConfig,
    issues: &mut Vec<RuntimeCheckIssue>,
) -> Result<(), EngineError> {
    let mut by_location: HashMap<_, usize> = HashMap::with_capacity(state.items.len());
    // Valid cells retain just their first ordinal. Allocate occupant lists only for actual
    // conflicts; sorting by first ordinal preserves diagnostic order without N singleton Vecs.
    let mut conflicts: BTreeMap<usize, Vec<u64>> = BTreeMap::new();
    for (index, item) in state.items.iter().enumerate() {
        let key = (
            &item.location.space,
            item.location.position.x,
            item.location.position.y,
        );
        match by_location.entry(key) {
            Entry::Occupied(entry) => {
                let first = *entry.get();
                conflicts
                    .entry(first)
                    .or_insert_with(|| vec![state.items[first].id])
                    .push(item.id);
            }
            Entry::Vacant(entry) => {
                entry.insert(index);
            }
        }
    }
    for (first, item_ids) in conflicts {
        issues.push(RuntimeCheckIssue::LocationOccupied {
            item_ids,
            location: state.items[first].location.clone(),
        });
    }
    let mut geometry_by_space: HashMap<_, Option<&crate::board_geometry::BoardGeometry>> =
        HashMap::with_capacity(state.spaces.len());
    for item in state.items.iter() {
        let geometry = match geometry_by_space.entry(&item.location.space) {
            Entry::Occupied(entry) => entry.into_mut(),
            Entry::Vacant(entry) => entry.insert(
                state
                    .space_definition(&item.location.space)
                    .and_then(|uid| config.spaces.get(uid))
                    .map(|definition| &definition.geometry),
            ),
        };
        if geometry
            .as_ref()
            .is_some_and(|geometry| !geometry.is_cell(&item.location.position))
        {
            issues.push(RuntimeCheckIssue::LocationUnavailable {
                item_id: item.id,
                location: item.location.clone(),
            });
        }
    }
    Ok(())
}

struct CheckScope<'a> {
    previous: Option<&'a CheckpointState>,
    previous_jobs: Option<&'a Rc<Vec<Job>>>,
    same_ids: bool,
    same_locations: bool,
    same_inventories: bool,
}

impl<'a> CheckScope<'a> {
    fn new(state: &CheckpointState, previous: Option<&'a CheckpointState>) -> Self {
        let mut scope = Self {
            previous,
            previous_jobs: None,
            same_ids: false,
            same_locations: false,
            same_inventories: false,
        };
        let Some(before) = previous else {
            return scope;
        };
        if before.items.len() != state.items.len() {
            return scope;
        }
        scope.same_ids = true;
        // Shared strong identity proves the paid population; live owner definitions
        // remain its other inputs under this Engine's unchanged Config.
        scope.previous_jobs = Rc::ptr_eq(&before.jobs, &state.jobs).then_some(&before.jobs);
        scope.same_locations = before.spaces == state.spaces;
        scope.same_inventories = scope.same_locations
            && before.current_space == state.current_space
            && before.previous_space == state.previous_space;
        for (before, item) in before.items.iter().zip(state.items.iter()) {
            if before.shares_fields(item) {
                continue;
            }
            if before.id != item.id {
                scope.same_ids = false;
                scope.previous_jobs = None;
                scope.same_locations = false;
                scope.same_inventories = false;
                continue;
            }
            // Under Engine's same Config, actual ordered IDs and definition UIDs prove
            // first-owner recipe lookup. Matching IDs alone cannot prove a recipe.
            if scope.previous_jobs.is_some() && before.item_uid != item.item_uid {
                scope.previous_jobs = None;
            }
            if before.location != item.location {
                scope.same_locations = false;
            }
            if before.location.space != item.location.space {
                scope.same_inventories = false;
            }
        }
        scope
    }

    fn needs_item_check(&self, ordinal: usize, item: &RuntimeItem) -> bool {
        self.previous
            .and_then(|before| before.items.get(ordinal))
            .is_none_or(|before| !before.shares_fields(item))
    }

    fn needs_atmosphere_check(&self, state: &CheckpointState) -> bool {
        // Both live handles pin the complete admitted map, including f64 transition fields.
        // Presence is part of the proof: None never aliases a present empty map.
        self.previous.is_none_or(|before| {
            !Rc::ptr_eq(&before.spaces, &state.spaces)
                || match (&before.atmosphere_by_space, &state.atmosphere_by_space) {
                    (None, None) => false,
                    (Some(before), Some(current)) => !Rc::ptr_eq(before, current),
                    _ => true,
                }
        })
    }
}

/// Assemble exact domain checks in current checkRuntimeFx category order. The empty
/// fromConfig world bypasses admission until the separate start transaction initializes it.
pub fn assert_valid(state: &CheckpointState, config: &GameConfig) -> Result<(), EngineError> {
    assert_successor_valid(state, config, None, None)
}

/// Engine alone supplies a successfully admitted predecessor under its immutable Config.
/// Lookup preparation is separate: it proves no validity and is never forced here.
pub(crate) fn assert_successor_valid(
    state: &CheckpointState,
    config: &GameConfig,
    previous: Option<&CheckpointState>,
    population: Option<&ItemPopulation>,
) -> Result<(), EngineError> {
    if state.current_space != 0
        && state
            .find_space(0, config.start.current_space_uid)
            .is_none()
    {
        return Err(EngineError::new(
            ErrorKind::InvalidRuntime,
            "Started world requires its canonical global home Space.",
        ));
    }
    let scope = CheckScope::new(state, previous);
    // Missing definitions precede every issue category. Borrow directly instead of retaining
    // an N-entry definition vector; only changed payloads need a later schedule lookup.
    for (ordinal, item) in state.items.iter().enumerate() {
        if scope.needs_item_check(ordinal, item) {
            definition(config, item)?;
        }
    }
    let mut result = RuntimeCheckResult { issues: Vec::new() };
    for (ordinal, item) in state.items.iter().enumerate() {
        if scope.needs_item_check(ordinal, item) {
            result
                .issues
                .extend(counter_validation::check(item, &config.counter_uids));
        }
    }
    if scope.needs_atmosphere_check(state) {
        result
            .issues
            .extend(atmosphere_validation::check(state, config));
    }
    if let Some(uid) = &state.current_playlist_uid
        && !config.playlist_uids.contains(uid)
    {
        result
            .issues
            .push(RuntimeCheckIssue::CurrentPlaylistMissing { playlist_uid: *uid });
    }
    if !scope.same_inventories {
        result
            .issues
            .extend(inventory_validation::check(state, config));
    }
    if !scope.same_ids {
        check_item_ids(state, &mut result.issues);
    }
    for (ordinal, item) in state.items.iter().enumerate() {
        if scope.needs_item_check(ordinal, item) {
            result
                .issues
                .extend(schedule_validation::check(item, definition(config, item)?)?);
        }
    }
    if scope.previous_jobs.is_none() {
        result.issues.extend(job_validation::check_with_population(
            state, config, population,
        )?);
    }
    if !scope.same_locations {
        check_locations(state, config, &mut result.issues)?;
    }
    if result.issues.is_empty() {
        Ok(())
    } else {
        Err(EngineError::domain(
            DomainError::RuntimeInvalid { result },
            "The Game runtime is invalid.",
        ))
    }
}

fn definition<'a>(
    config: &'a GameConfig,
    item: &RuntimeItem,
) -> Result<&'a crate::game_config::ItemDefinition, EngineError> {
    config.items.get(&item.item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: None,
                item_uid: Some(item.item_uid),
            },
            format!("Item {} is missing.", item.item_uid),
        )
    })
}

/// Restore and public native mutation admit the one identity namespace. References
/// are checked by their semantic owners; only independently issued values enter here.
pub(crate) fn assert_identity_values(
    state: &CheckpointState,
    cursor: u64,
) -> Result<(), EngineError> {
    const MAX: u64 = crate::runtime_identity::MAX_RUNTIME_ID;
    if cursor > MAX {
        return Err(EngineError::new(
            ErrorKind::InvalidRuntime,
            "Runtime identity cursor is invalid.",
        ));
    }
    let mut issued = HashSet::new();
    let mut admit = |id: u64| {
        if id == 0 || id > cursor || !issued.insert(id) {
            Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Runtime identities must be unique across roles and within the cursor.",
            ))
        } else {
            Ok(())
        }
    };
    for item in state.items.iter() {
        admit(item.id)?;
        admit(item.revision)?;
        if let Some(hold) = item.item_hold_id {
            admit(hold)?;
        }
    }
    for job in state.jobs.iter() {
        admit(job.id)?;
    }
    for space in state.spaces.iter() {
        admit(space.id)?;
    }
    Ok(())
}

pub fn assert_checkpoint(checkpoint: &Checkpoint, config: &GameConfig) -> Result<(), EngineError> {
    assert_identity_values(&checkpoint.state, checkpoint.identity_cursor)?;
    crate::game_random::WorldRandom::new(checkpoint.random)?;
    assert_valid(&checkpoint.state, config)
}
