use std::rc::Rc;

use crate::outcome_result::{OutcomeBlock, OutcomeBlockReason};
use serde::Deserialize;

use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent, JobEvent};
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

fn replacement_site(
    items: &[RuntimeItem],
    owner_id: &str,
    location: &BoardLocation,
) -> Option<(usize, Option<bool>)> {
    let occupies_cell = |item: &RuntimeItem| {
        item.location.position == location.position && item.location.space == location.space
    };
    let mut items = items.iter().enumerate();
    let mut occupied_before = false;
    let (index, owner) = items.find(|(_, item)| {
        if item.id == owner_id {
            return true;
        }
        occupied_before = occupied_before || occupies_cell(item);
        false
    })?;
    // Only this occurrence is retired by leaf cleanup. Inventory destruction can
    // also remove a claimant, so those replacements read occupancy after cleanup.
    let occupied = owner
        .inventories
        .as_ref()
        .is_none_or(|rooms| rooms.is_empty())
        .then(|| occupied_before || items.any(|(_, item)| occupies_cell(item)));
    Some((index, occupied))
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
    let mut candidate = draft.fork();
    let mut aborts_work = false;
    for job in candidate.state.jobs.iter() {
        if job.owner_item_id == owner.id {
            aborts_work = true;
            candidate
                .facts
                .push(EngineFact::Event(GameEvent::JobAborted {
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
        Rc::make_mut(&mut candidate.state.jobs).retain(|job| job.owner_item_id != owner.id);
    }
    // Without owned spaces, cleanup removes only this ordinal. A successor is appended.
    if owner
        .inventories
        .as_ref()
        .is_none_or(|rooms| rooms.is_empty())
    {
        candidate.invalidate_for_single_item_removal(index, replacement.is_some());
    } else {
        candidate.invalidate_item_population();
    }
    candidate.facts.extend(crate::space::remove_item_with_slot(
        &mut candidate.state,
        &owner.id,
        occupied.map(|_| index),
        config,
    )?);
    if let Some(replacement) = replacement {
        let definition_uid = candidate
            .state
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
        if replacement.location != owner.location
            || position.x >= geometry.width
            || position.y >= geometry.height
            || geometry.mask.iter().any(|cell| cell == position)
            || occupied.unwrap_or_else(|| {
                candidate
                    .state
                    .items
                    .iter()
                    .any(|item| item.location == owner.location)
            })
        {
            return Ok(OutcomeStatus::Blocked(OutcomeBlock::new(
                OutcomeBlockReason::PlacementUnavailable {
                    item_uid: replacement.item_uid.clone(),
                    space: owner.location.space.clone(),
                    placement: Placement::Drop,
                    quantity: 1,
                    remaining_quantity: 1,
                },
                "board:full",
            )));
        }
        candidate
            .facts
            .push(EngineFact::Event(GameEvent::ItemSpawned {
                item_id: replacement.id.clone(),
                item_uid: replacement.item_uid.clone(),
                origin_item_id: owner.id.clone(),
                location: replacement.location.clone(),
            }));
        Rc::make_mut(&mut candidate.state.items).push(replacement);
    }
    draft.adopt(candidate);
    Ok(OutcomeStatus::Accepted)
}
