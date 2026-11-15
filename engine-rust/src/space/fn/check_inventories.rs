use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::inventory_issue::InventoryIssueReason;
use crate::runtime_check_result::{RuntimeCheckIssue, RuntimeIssuePathPart};
use std::collections::{HashMap, HashSet};

fn issue(
    issues: &mut Vec<RuntimeCheckIssue>,
    space: u64,
    item_id: Option<u64>,
    path: Vec<RuntimeIssuePathPart>,
    reason: InventoryIssueReason,
) {
    issues.push(RuntimeCheckIssue::Inventory {
        item_id,
        space,
        path,
        reason,
    });
}
fn field(name: &str) -> RuntimeIssuePathPart {
    RuntimeIssuePathPart::Field(name.into())
}

/// Numeric rows are the sole room identity and owner edges. A saved graph may
/// reference only living owners/rooms and must not contain a containment cycle.
pub fn check(state: &CheckpointState, config: &GameConfig) -> Vec<RuntimeCheckIssue> {
    let mut issues = Vec::new();
    let owners: HashMap<_, _> = state
        .items
        .iter()
        .enumerate()
        .map(|(index, item)| (item.id, index))
        .collect();
    let mut pairs = HashSet::new();
    for (index, row) in state.spaces.iter().enumerate() {
        let path = || vec![field("spaces"), RuntimeIssuePathPart::Index(index)];
        if !pairs.insert((row.owner_id, row.creating_def)) {
            issue(
                &mut issues,
                row.id,
                (row.owner_id != 0).then_some(row.owner_id),
                path(),
                InventoryIssueReason::DuplicateOwner,
            );
        }
        if !config.spaces.contains_key(&row.creating_def)
            || !config.spaces.contains_key(&row.active_def)
        {
            issue(
                &mut issues,
                row.id,
                None,
                path(),
                InventoryIssueReason::MissingSpace,
            );
        }
        if row.owner_id != 0 && !owners.contains_key(&row.owner_id) {
            issue(
                &mut issues,
                row.id,
                Some(row.owner_id),
                path(),
                InventoryIssueReason::MissingOwner,
            );
        }
    }
    let fresh = state.current_space == 0
        && state.spaces.is_empty()
        && state.items.is_empty()
        && state.jobs.is_empty()
        && state.previous_space.is_none();
    if !fresh && !state.contains_space(&state.current_space) {
        issue(
            &mut issues,
            state.current_space,
            None,
            vec![field("currentSpace")],
            InventoryIssueReason::UninitializedInstance,
        );
    }
    if let Some(space) = state.previous_space
        && !state.contains_space(&space)
    {
        issue(
            &mut issues,
            space,
            None,
            vec![field("previousSpace")],
            InventoryIssueReason::UninitializedInstance,
        );
    }
    let mut settled = HashSet::new();
    let mut cycles = HashSet::new();
    for (root, item) in state.items.iter().enumerate() {
        if !state.contains_space(&item.location.space) {
            issue(
                &mut issues,
                item.location.space,
                Some(item.id),
                vec![
                    field("items"),
                    RuntimeIssuePathPart::Index(root),
                    field("location"),
                    field("space"),
                ],
                InventoryIssueReason::UninitializedInstance,
            );
        }
        let mut path = Vec::new();
        let mut positions = HashMap::new();
        let mut current = Some(root);
        while let Some(index) = current {
            if settled.contains(&index) {
                break;
            }
            if let Some(position) = positions.insert(index, path.len()) {
                cycles.extend(path[position..].iter().copied());
                break;
            }
            path.push(index);
            current = state
                .space(&state.items[index].location.space)
                .and_then(|row| {
                    (row.owner_id != 0)
                        .then(|| owners.get(&row.owner_id).copied())
                        .flatten()
                });
        }
        settled.extend(path);
    }
    for (index, item) in state.items.iter().enumerate() {
        if cycles.contains(&index) {
            issue(
                &mut issues,
                item.location.space,
                Some(item.id),
                vec![
                    field("items"),
                    RuntimeIssuePathPart::Index(index),
                    field("location"),
                    field("space"),
                ],
                InventoryIssueReason::SelfContained,
            );
        }
    }
    issues
}
