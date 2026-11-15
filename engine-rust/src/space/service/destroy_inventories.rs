use crate::game_config::GameConfig;
use crate::game_event::GameEvent;
use crate::game_persistence::CheckpointState;
use crate::runtime_item::RuntimeItem;
use std::collections::HashSet;
use std::rc::Rc;

pub struct InventoryDestruction {
    pub removed: Vec<RuntimeItem>,
    pub evacuation: Option<GameEvent>,
}

/// Space rows are the sole owner edges. Retire the complete descendant world
/// without lifecycle output or refunds; independent rooms remain initialized.
pub fn destroy(
    state: &mut CheckpointState,
    removed_items: &[RuntimeItem],
    config: &GameConfig,
) -> InventoryDestruction {
    let mut owners: HashSet<_> = removed_items.iter().map(|item| item.id).collect();
    let mut spaces = HashSet::new();
    loop {
        let before = (owners.len(), spaces.len());
        for row in state.spaces.iter() {
            if row.owner_id != 0 && owners.contains(&row.owner_id) {
                spaces.insert(row.id);
            }
        }
        for item in state.items.iter() {
            if spaces.contains(&item.location.space) {
                owners.insert(item.id);
            }
        }
        if before == (owners.len(), spaces.len()) {
            break;
        }
    }
    if spaces.is_empty() {
        return InventoryDestruction {
            removed: Vec::new(),
            evacuation: None,
        };
    }
    let removed: Vec<_> = state
        .items
        .iter()
        .filter(|item| spaces.contains(&item.location.space))
        .cloned()
        .collect();
    let ids: HashSet<_> = removed.iter().map(|item| item.id).collect();
    if !ids.is_empty() {
        Rc::make_mut(&mut state.items).retain(|item| !ids.contains(&item.id));
        Rc::make_mut(&mut state.jobs).retain(|job| !ids.contains(&job.owner_item_id));
    }
    if state
        .previous_space
        .as_ref()
        .is_some_and(|space| spaces.contains(space))
    {
        state.previous_space = None;
    }
    let evacuation = spaces.contains(&state.current_space).then(|| {
        let home = state
            .find_space(0, config.start.current_space_uid)
            .expect("Started world requires its canonical global home Space.")
            .id;
        let previous_space = std::mem::replace(&mut state.current_space, home);
        GameEvent::CurrentSpaceChanged {
            previous_space,
            current_space: home,
            destroyed_space_uid: state.space_definition(&previous_space).copied(),
        }
    });
    Rc::make_mut(&mut state.spaces).retain(|row| !spaces.contains(&row.id));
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
