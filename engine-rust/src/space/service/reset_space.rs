use crate::create_runtime_item::create;
use crate::destroy_inventories::destroy;
use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_runtime::RuntimeDraft;
use crate::item_location::BoardLocation;
use crate::outcome_result::OutcomeBlockReason;
use crate::runtime_identity::RuntimeIdAllocator;
use std::collections::HashSet;
use std::rc::Rc;

/// Reset preserves the addressed row's ID, creating definition and owner. Only
/// its active definition and authored occupants change in the unpublished world.
pub fn reset(
    draft: &mut RuntimeDraft,
    space: &u64,
    space_uid: &u32,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator<'_>,
) -> Result<Vec<EngineFact>, EngineError> {
    let definition = config.spaces.get(space_uid).ok_or_else(|| {
        EngineError::blocked(
            OutcomeBlockReason::SpaceNotFound {
                space: None,
                space_uid: Some(*space_uid),
            },
            "Space definition is missing.",
        )
    })?;
    let row = draft
        .state
        .spaces
        .iter()
        .position(|row| row.id == *space)
        .ok_or_else(|| {
            EngineError::blocked(
                OutcomeBlockReason::SpaceNotFound {
                    space: Some(*space),
                    space_uid: None,
                },
                "Space instance is missing.",
            )
        })?;
    let mut removed: Vec<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.location.space == *space)
        .cloned()
        .collect();
    let discarded: HashSet<_> = removed.iter().map(|item| item.id).collect();
    draft.invalidate_item_population();
    if !discarded.is_empty() {
        Rc::make_mut(&mut draft.state.items).retain(|item| !discarded.contains(&item.id));
        Rc::make_mut(&mut draft.state.jobs).retain(|job| !discarded.contains(&job.owner_item_id));
    }
    if let Some(atmospheres) = &mut draft.state.atmosphere_by_space
        && atmospheres.contains_key(space)
    {
        Rc::make_mut(atmospheres).remove(space);
    }
    Rc::make_mut(&mut draft.state.spaces)[row].active_def = *space_uid;
    for cell in &definition.board {
        let item = create(
            &cell.item_uid,
            BoardLocation {
                space: *space,
                position: cell.position.clone(),
            },
            config,
            identity,
        )?;
        Rc::make_mut(&mut draft.state.items).push(item);
    }
    let destroyed = destroy(&mut draft.state, &removed, config);
    removed.extend(destroyed.removed);
    let mut facts = Vec::new();
    if let Some(evacuation) = destroyed.evacuation {
        facts.push(EngineFact::Event(evacuation));
    }
    for item in removed {
        facts.push(EngineFact::Event(GameEvent::ItemRemoved {
            snapshot: item.terminal_snapshot(config)?,
        }));
    }
    facts.push(EngineFact::Event(GameEvent::SpaceReset {
        space: *space,
        space_uid: *space_uid,
    }));
    Ok(facts)
}
