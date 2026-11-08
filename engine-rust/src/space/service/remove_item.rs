use crate::input_plan_failure::InputPlanFailure;
use crate::outcome_result::OutcomeBlockReason;
use std::collections::HashSet;

use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::runtime_item::RuntimeItem;

fn clear_defaults(state: &mut CheckpointState, ids: &HashSet<String>) {
    if let Some(defaults) = &mut state.default_production_by_owner_item_id {
        defaults.retain(|id, _| !ids.contains(id));
        if defaults.is_empty() {
            state.default_production_by_owner_item_id = None;
        }
    }
}

/// Direct material removal rejects busy roots; interior destruction discards paid work.
pub fn remove_item(
    state: &mut CheckpointState,
    item_id: &str,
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
    let index = state
        .items
        .iter()
        .position(|item| item.id == item_id)
        .ok_or_else(|| {
            EngineError::blocked(
                OutcomeBlockReason::InputRunPlanInvalid {
                    owner_item_id: None,
                    production_uid: None,
                    input_index: None,
                    item_id: item_id.to_owned(),
                    reason: InputPlanFailure::MaterialMissing,
                },
                "Selected material no longer exists.",
            )
        })?;
    let root = state.items.remove(index);
    clear_defaults(state, &HashSet::from([root.id.clone()]));
    let mut spaces: HashSet<String> = root
        .inventories
        .as_ref()
        .into_iter()
        .flat_map(|bindings| bindings.values().cloned())
        .collect();
    loop {
        let count = spaces.len();
        for item in &state.items {
            if spaces.contains(&item.location.space) {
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
    state.items.retain(|item| {
        if spaces.contains(&item.location.space) {
            removed.push(item.clone());
            false
        } else {
            true
        }
    });
    let discarded: HashSet<_> = removed.iter().map(|item| item.id.clone()).collect();
    state
        .jobs
        .retain(|job| !discarded.contains(&job.owner_item_id));
    clear_defaults(state, &discarded);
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
    state
        .space_uid_by_instance
        .retain(|space, _| !spaces.contains(space));
    if let Some(atmospheres) = &mut state.atmosphere_by_space {
        atmospheres.retain(|space, _| !spaces.contains(space));
    }
    for item in std::iter::once(&root).chain(removed.iter()) {
        facts.push(EngineFact::Event(GameEvent::ItemRemoved {
            snapshot: item.terminal_snapshot(config)?,
        }));
    }
    Ok(facts)
}
