use std::collections::HashSet;
use std::rc::Rc;

use crate::game_config::GameConfig;
use crate::game_event::GameEvent;
use crate::game_persistence::CheckpointState;
use crate::runtime_item::RuntimeItem;

pub struct InventoryDestruction {
    pub removed: Vec<RuntimeItem>,
    pub evacuation: Option<GameEvent>,
}

/// Permanently retire the exact removed owners' room trees. No interior work, lifecycle,
/// refunds or replacement effects run; the caller owns terminal snapshots and receipt order.
pub fn destroy(
    state: &mut CheckpointState,
    removed_items: &[RuntimeItem],
    config: &GameConfig,
) -> InventoryDestruction {
    let mut spaces: HashSet<_> = removed_items
        .iter()
        .flat_map(|item| {
            item.inventories
                .as_ref()
                .into_iter()
                .flat_map(|bindings| bindings.values().cloned())
        })
        .collect();
    if spaces.is_empty() {
        return InventoryDestruction {
            removed: Vec::new(),
            evacuation: None,
        };
    }
    let mut removes_items = false;
    loop {
        let count = spaces.len();
        for item in state.items.iter() {
            if spaces.contains(&item.location.space) {
                removes_items = true;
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
    let removed: Vec<_> = if removes_items {
        state
            .items
            .iter()
            .filter(|item| spaces.contains(&item.location.space))
            .cloned()
            .collect()
    } else {
        Vec::new()
    };
    let ids: HashSet<_> = removed.iter().map(|item| item.id.as_str()).collect();
    if !ids.is_empty() {
        Rc::make_mut(&mut state.items).retain(|item| !ids.contains(item.id.as_str()));
    }
    if !ids.is_empty()
        && state
            .jobs
            .iter()
            .any(|job| ids.contains(job.owner_item_id.as_str()))
    {
        Rc::make_mut(&mut state.jobs).retain(|job| !ids.contains(job.owner_item_id.as_str()));
    }
    if state
        .previous_space
        .as_ref()
        .is_some_and(|space| spaces.contains(space))
    {
        state.previous_space = None;
    }
    let evacuation = spaces.contains(&state.current_space).then(|| {
        let previous_space =
            std::mem::replace(&mut state.current_space, config.home_instance.clone());
        GameEvent::CurrentSpaceChanged {
            destroyed_space_uid: state.space_uid_by_instance.get(&previous_space).cloned(),
            previous_space,
            current_space: state.current_space.clone(),
        }
    });
    Rc::make_mut(&mut state.space_uid_by_instance).retain(|space, _| !spaces.contains(space));
    if let Some(atmospheres) = &mut state.atmosphere_by_space
        && atmospheres.keys().any(|space| spaces.contains(space))
    {
        Rc::make_mut(atmospheres).retain(|space, _| !spaces.contains(space));
    }
    InventoryDestruction {
        removed,
        evacuation,
    }
}
