use std::rc::Rc;

use crate::outcome_result::{OutcomeBlock, OutcomeBlockReason};
use serde::Deserialize;

use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent, JobEvent};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::item_location::{BoardLocation, Position};
use crate::outcome_result::OutcomeStatus;
use crate::prepared_outcome::Placement;
use crate::runtime_item::RuntimeItem;

#[derive(Deserialize)]
struct Geometry {
    width: u64,
    height: u64,
    #[serde(default)]
    mask: Vec<Position>,
}

fn occupies_cell(item: &RuntimeItem, location: &BoardLocation) -> bool {
    item.location.position == location.position && item.location.space == location.space
}

fn replacement_site(
    items: &[RuntimeItem],
    owner_id: &str,
    location: &BoardLocation,
) -> Option<(usize, Option<bool>)> {
    let mut items = items.iter().enumerate();
    let mut occupied_before = false;
    let (index, owner) = items.find(|(_, item)| {
        if item.id == owner_id {
            return true;
        }
        occupied_before = occupied_before || occupies_cell(item, location);
        false
    })?;
    // Every occurrence of this ID retires. Inventory destruction can also
    // remove another claimant, so those replacements read occupancy after cleanup.
    let occupied = owner
        .inventories
        .as_ref()
        .is_none_or(|rooms| rooms.is_empty())
        .then(|| {
            occupied_before
                || items.any(|(_, item)| item.id != owner_id && occupies_cell(item, location))
        });
    Some((index, occupied))
}

fn has_alias(draft: &RuntimeDraft, index: usize, owner_id: &str) -> bool {
    if draft
        .prepared_item_population()
        .is_some_and(|population| population.has_unique_ids(draft.state.items.len()))
    {
        return false;
    }
    draft
        .state
        .items
        .iter()
        .skip(index + 1)
        .any(|item| item.id == owner_id)
}

fn abort_owned_jobs(draft: &mut RuntimeDraft, owner: &RuntimeItem) {
    let mut aborts_work = false;
    for job in draft.state.jobs.iter() {
        if job.owner_item_id == owner.id {
            aborts_work = true;
            draft.facts.push(EngineFact::Event(GameEvent::JobAborted {
                job: JobEvent {
                    space: owner.location.space.clone(),
                    job_id: job.id.clone(),
                    owner_item_id: owner.id.clone(),
                    item_uid: owner.item_uid.clone(),
                    production_uid: job.production_uid.clone(),
                },
                reason: "owner-removed".to_owned(),
            }));
        }
    }
    if aborts_work {
        Rc::make_mut(&mut draft.state.jobs).retain(|job| job.owner_item_id != owner.id);
    }
}

fn replacement_block(
    state: &CheckpointState,
    owner: &RuntimeItem,
    replacement: &RuntimeItem,
    config: &GameConfig,
    occupied: impl FnOnce() -> bool,
) -> Result<Option<OutcomeBlock>, EngineError> {
    let definition_uid = state
        .space_uid_by_instance
        .get(&owner.location.space)
        .ok_or_else(|| {
            EngineError::blocked(
                OutcomeBlockReason::SpaceNotFound {
                    space: Some(owner.location.space.clone()),
                    space_uid: None,
                },
                "Replacement origin Space is missing.",
            )
        })?;
    let source = config.spaces.get(definition_uid).ok_or_else(|| {
        EngineError::blocked(
            OutcomeBlockReason::SpaceNotFound {
                space: Some(owner.location.space.clone()),
                space_uid: Some(definition_uid.clone()),
            },
            "Replacement origin definition is missing.",
        )
    })?;
    let geometry = Geometry::deserialize(source)
        .map_err(|error| EngineError::new(ErrorKind::InvalidRuntime, error.to_string()))?;
    let position = &owner.location.position;
    Ok((replacement.location != owner.location
        || position.x >= geometry.width
        || position.y >= geometry.height
        || geometry.mask.iter().any(|cell| cell == position)
        || occupied())
    .then(|| {
        OutcomeBlock::new(
            OutcomeBlockReason::PlacementUnavailable {
                item_uid: replacement.item_uid.clone(),
                space: owner.location.space.clone(),
                placement: Placement::Drop,
                quantity: 1,
                remaining_quantity: 1,
            },
            "board:full",
        )
    }))
}

fn spawn_replacement(draft: &mut RuntimeDraft, owner: &RuntimeItem, replacement: RuntimeItem) {
    draft.facts.push(EngineFact::Event(GameEvent::ItemSpawned {
        item_id: replacement.id.clone(),
        item_uid: replacement.item_uid.clone(),
        origin_item_id: owner.id.clone(),
        location: replacement.location.clone(),
    }));
    Rc::make_mut(&mut draft.state.items).push(replacement);
}

/// A single Interval leaf has proved the first live slot and absence of owned rooms.
/// Once its removal snapshot and placement are admitted, no later write can block it.
pub(crate) fn replace_leaf(
    draft: &mut RuntimeDraft,
    index: usize,
    owner: &RuntimeItem,
    replacement: RuntimeItem,
    config: &GameConfig,
) -> Result<OutcomeStatus, EngineError> {
    let removed = crate::space::item_removed(owner, config)?;
    let known_unique = draft
        .prepared_item_population()
        .is_some_and(|population| population.has_unique_ids(draft.state.items.len()));
    let mut aliases = false;
    let blocked = replacement_block(&draft.state, owner, &replacement, config, || {
        draft.state.items.iter().enumerate().any(|(slot, item)| {
            if slot == index {
                return false;
            }
            if !known_unique && item.id == owner.id {
                aliases = true;
                return false;
            }
            occupies_cell(item, &owner.location)
        })
    })?;
    if let Some(cause) = blocked {
        return Ok(OutcomeStatus::Blocked(cause));
    }

    abort_owned_jobs(draft, owner);
    draft.invalidate_item_population();
    if aliases {
        Rc::make_mut(&mut draft.state.items).retain(|item| item.id != owner.id);
    } else {
        crate::space::remove_item_at(&mut draft.state, index);
    }
    draft.facts.push(removed);
    spawn_replacement(draft, owner, replacement);
    Ok(OutcomeStatus::Accepted)
}

/// Force removal owns root cancellation and exact identity cleanup. Interior Jobs are
/// discarded silently by Space lifetime; a replacement must claim only the released cell.
pub fn remove(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    replacement: Option<RuntimeItem>,
    config: &GameConfig,
) -> Result<OutcomeStatus, EngineError> {
    let target = match &replacement {
        Some(item) => replacement_site(&draft.state.items, owner_id, &item.location),
        None => draft
            .state
            .items
            .iter()
            .position(|item| item.id == owner_id)
            .map(|index| (index, None)),
    };
    let Some((index, occupied)) = target else {
        return Ok(OutcomeStatus::Accepted);
    };
    let owner = &draft.state.items[index];
    owner.assert_available()?;
    let unique = !has_alias(draft, index, &owner.id);
    let mut candidate = draft.fork();
    abort_owned_jobs(&mut candidate, owner);
    candidate.invalidate_item_population();
    candidate.facts.extend(crate::space::remove_item_with_slot(
        &mut candidate.state,
        &owner.id,
        unique.then_some(index),
        config,
    )?);
    if let Some(replacement) = replacement {
        let blocked = replacement_block(&candidate.state, owner, &replacement, config, || {
            occupied.unwrap_or_else(|| {
                candidate
                    .state
                    .items
                    .iter()
                    .any(|item| item.location == owner.location)
            })
        })?;
        if let Some(cause) = blocked {
            return Ok(OutcomeStatus::Blocked(cause));
        }
        spawn_replacement(&mut candidate, owner, replacement);
    }
    draft.adopt(candidate);
    Ok(OutcomeStatus::Accepted)
}
