use crate::outcome_result::OutcomeBlockReason;
use std::collections::HashSet;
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

/// A supplied slot identifies the first matching Item in this exact Item order.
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
    let root = remove_item_at(state, index);
    if known_slot.is_some()
        && root
            .inventories
            .as_ref()
            .is_none_or(|rooms| rooms.is_empty())
    {
        return Ok(vec![item_removed(&root, config)?]);
    }
    let mut spaces: HashSet<String> = root
        .inventories
        .as_ref()
        .into_iter()
        .flat_map(|bindings| bindings.values().cloned())
        .collect();
    let mut removes_interior_items = false;
    loop {
        let count = spaces.len();
        for item in state.items.iter() {
            if spaces.contains(&item.location.space) {
                removes_interior_items = true;
                spaces.extend(
                    item.inventories
                        .as_ref()
                        .into_iter()
                        .flat_map(|bindings| bindings.values().cloned()),
                );
            }
        }
        if spaces.len() == count {
            break;
        }
    }
    let mut removed: Vec<RuntimeItem> = Vec::new();
    if removes_interior_items {
        Rc::make_mut(&mut state.items).retain(|item| {
            if spaces.contains(&item.location.space) {
                removed.push(item.clone());
                false
            } else {
                true
            }
        });
    }
    let discarded: HashSet<_> = removed.iter().map(|item| item.id.clone()).collect();
    if !discarded.is_empty()
        && state
            .jobs
            .iter()
            .any(|job| discarded.contains(&job.owner_item_id))
    {
        Rc::make_mut(&mut state.jobs).retain(|job| !discarded.contains(&job.owner_item_id));
    }
    if state
        .previous_space
        .as_ref()
        .is_some_and(|space| spaces.contains(space))
    {
        state.previous_space = None;
    }
    let mut facts = Vec::new();
    if spaces.contains(&state.current_space) {
        let previous_space =
            std::mem::replace(&mut state.current_space, config.home_instance.clone());
        facts.push(EngineFact::Event(GameEvent::CurrentSpaceChanged {
            destroyed_space_uid: state.space_uid_by_instance.get(&previous_space).cloned(),
            previous_space,
            current_space: state.current_space.clone(),
        }));
    }
    if !spaces.is_empty() {
        Rc::make_mut(&mut state.space_uid_by_instance).retain(|space, _| !spaces.contains(space));
    }
    if !spaces.is_empty()
        && let Some(atmospheres) = &mut state.atmosphere_by_space
        && atmospheres.keys().any(|space| spaces.contains(space))
    {
        Rc::make_mut(atmospheres).retain(|space, _| !spaces.contains(space));
    }
    for item in std::iter::once(&root).chain(removed.iter()) {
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
