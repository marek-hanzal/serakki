use crate::outcome_result::OutcomeBlockReason;
use std::rc::Rc;

use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::runtime_item::RuntimeItem;

/// Identity cleanup requires an idle root; destructive callers abort its work first.
pub fn remove_item(
    state: &mut CheckpointState,
    item_id: &str,
    config: &GameConfig,
) -> Result<Vec<EngineFact>, EngineError> {
    remove_item_with_slot(state, item_id, None, config)
}

/// A supplied slot proves the only matching Item in this exact Item order.
/// Cancelling root Jobs keeps that order, so a known leaf needs no subtree walk.
pub(crate) fn remove_item_with_slot(
    state: &mut CheckpointState,
    item_id: &str,
    first_slot: Option<usize>,
    config: &GameConfig,
) -> Result<Vec<EngineFact>, EngineError> {
    if state.jobs.iter().any(|job| job.owner_item_id == item_id) {
        return Err(EngineError::blocked(
            OutcomeBlockReason::JobOwnerBusy {
                owner_item_id: item_id.to_owned(),
                job_ids: state
                    .jobs
                    .iter()
                    .filter(|job| job.owner_item_id == item_id)
                    .map(|job| job.id.clone())
                    .collect(),
            },
            "Material owns active work.",
        ));
    }
    let known_slot = first_slot.filter(|&index| {
        state
            .items
            .get(index)
            .is_some_and(|item| item.id == item_id)
    });
    let index = known_slot
        .or_else(|| state.items.iter().position(|item| item.id == item_id))
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(item_id.to_owned()),
                    item_uid: None,
                },
                "The selected Item no longer exists.",
            )
        })?;
    let unique = known_slot.is_some()
        || !state
            .items
            .iter()
            .skip(index + 1)
            .any(|item| item.id == item_id);
    let root = if unique {
        remove_item_at(state, index)
    } else {
        let root = state.items[index].clone();
        Rc::make_mut(&mut state.items).retain(|item| item.id != item_id);
        root
    };
    if known_slot.is_some()
        && root
            .inventories
            .as_ref()
            .is_none_or(|rooms| rooms.is_empty())
    {
        return Ok(vec![item_removed(&root, config)?]);
    }
    // Only the first live root owns cleanup and its terminal receipt. Aliases
    // retire silently; exact room occupants own the separate interior receipts.
    let destroyed = crate::destroy_inventories::destroy(state, std::slice::from_ref(&root), config);
    let mut facts = Vec::new();
    if let Some(evacuation) = destroyed.evacuation {
        facts.push(EngineFact::Event(evacuation));
    }
    for item in std::iter::once(&root).chain(destroyed.removed.iter()) {
        facts.push(item_removed(item, config)?);
    }
    Ok(facts)
}

pub(crate) fn remove_item_at(state: &mut CheckpointState, index: usize) -> RuntimeItem {
    Rc::make_mut(&mut state.items).remove(index)
}

pub(crate) fn item_removed(
    item: &RuntimeItem,
    config: &GameConfig,
) -> Result<EngineFact, EngineError> {
    Ok(EngineFact::Event(GameEvent::ItemRemoved {
        snapshot: item.terminal_snapshot(config)?,
    }))
}
