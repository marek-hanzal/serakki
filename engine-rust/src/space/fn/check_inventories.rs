use std::collections::{HashMap, HashSet};

use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::inventory_issue::InventoryIssueReason;
use crate::resolve_space_instance::instance_id;
use crate::runtime_check_result::{RuntimeCheckIssue, RuntimeIssuePathPart};

fn inventory_issue(
    issues: &mut Vec<RuntimeCheckIssue>,
    space: &str,
    path: Vec<RuntimeIssuePathPart>,
    reason: InventoryIssueReason,
    item_id: Option<&str>,
) {
    issues.push(RuntimeCheckIssue::Inventory {
        item_id: item_id.map(str::to_owned),
        space: space.to_owned(),
        path,
        reason,
    });
}

fn field(name: &str) -> RuntimeIssuePathPart {
    RuntimeIssuePathPart::Field(name.to_owned())
}

fn inventory_cycles(state: &CheckpointState) -> HashSet<usize> {
    let mut owners_by_space = HashMap::new();
    let mut roots = Vec::new();
    for (index, item) in state.items.iter().enumerate() {
        for space in item.inventories.iter().flat_map(|rooms| rooms.values()) {
            if let std::collections::hash_map::Entry::Vacant(entry) =
                owners_by_space.entry(space.as_str())
            {
                entry.insert(index);
                roots.push(index);
            }
        }
    }
    let mut cycle_items = HashSet::new();
    let mut settled = HashSet::new();
    for root in roots {
        let mut path: Vec<usize> = Vec::new();
        let mut positions: HashMap<usize, usize> = HashMap::new();
        let mut owner = Some(root);
        while let Some(index) = owner {
            if settled.contains(&index) {
                break;
            }
            if let Some(position) = positions.get(&index) {
                cycle_items.extend(path[*position..].iter().copied());
                break;
            }
            positions.insert(index, path.len());
            path.push(index);
            owner = owners_by_space
                .get(state.items[index].location.space.as_str())
                .copied();
        }
        settled.extend(path);
    }
    cycle_items
}

/// Every initialized instance keeps its truthful creating address and live Inventory owner;
/// active definitions may change, while missing ownership and containment cycles reject load.
pub fn check(state: &CheckpointState, config: &GameConfig) -> Vec<RuntimeCheckIssue> {
    let mut issues = Vec::new();
    let globals: HashSet<_> = config
        .spaces
        .keys()
        .map(|uid| instance_id(uid, None))
        .collect();
    let mut owners = HashSet::new();
    let mut directly_contained = HashSet::new();
    for (index, item) in state.items.iter().enumerate() {
        for (space_uid, space) in item.inventories.iter().flat_map(|rooms| rooms.iter()) {
            let path = || {
                vec![
                    field("items"),
                    RuntimeIssuePathPart::Index(index),
                    field("inventories"),
                    field(space_uid),
                ]
            };
            if owners.contains(space.as_str()) {
                inventory_issue(
                    &mut issues,
                    space,
                    path(),
                    InventoryIssueReason::DuplicateOwner,
                    Some(&item.id),
                );
            }
            if *space != instance_id(space_uid, Some(&item.id)) {
                inventory_issue(
                    &mut issues,
                    space,
                    path(),
                    InventoryIssueReason::InvalidInstance,
                    Some(&item.id),
                );
            }
            if !config.spaces.contains_key(space_uid) {
                inventory_issue(
                    &mut issues,
                    space,
                    path(),
                    InventoryIssueReason::MissingSpace,
                    Some(&item.id),
                );
            }
            if !state.space_uid_by_instance.contains_key(space) {
                inventory_issue(
                    &mut issues,
                    space,
                    path(),
                    InventoryIssueReason::UninitializedInstance,
                    Some(&item.id),
                );
            }
            if item.location.space == *space {
                inventory_issue(
                    &mut issues,
                    space,
                    vec![
                        field("items"),
                        RuntimeIssuePathPart::Index(index),
                        field("location"),
                        field("space"),
                    ],
                    InventoryIssueReason::SelfContained,
                    Some(&item.id),
                );
                directly_contained.insert(index);
            }
            owners.insert(space.as_str());
        }
    }
    for (space, space_uid) in state.space_uid_by_instance.iter() {
        let path = || vec![field("spaceUidByInstance"), field(space)];
        if !config.spaces.contains_key(space_uid) {
            inventory_issue(
                &mut issues,
                space,
                path(),
                InventoryIssueReason::MissingSpace,
                None,
            );
        }
        if !globals.contains(space) && !owners.contains(space.as_str()) {
            inventory_issue(
                &mut issues,
                space,
                path(),
                InventoryIssueReason::MissingOwner,
                None,
            );
        }
    }
    if !state
        .space_uid_by_instance
        .contains_key(&state.current_space)
    {
        inventory_issue(
            &mut issues,
            &state.current_space,
            vec![field("currentSpace")],
            InventoryIssueReason::UninitializedInstance,
            None,
        );
    }
    if let Some(space) = &state.previous_space
        && !state.space_uid_by_instance.contains_key(space)
    {
        inventory_issue(
            &mut issues,
            space,
            vec![field("previousSpace")],
            InventoryIssueReason::UninitializedInstance,
            None,
        );
    }
    let cycle_items = inventory_cycles(state);
    for (index, item) in state.items.iter().enumerate() {
        let path = || {
            vec![
                field("items"),
                RuntimeIssuePathPart::Index(index),
                field("location"),
                field("space"),
            ]
        };
        if !state
            .space_uid_by_instance
            .contains_key(&item.location.space)
        {
            inventory_issue(
                &mut issues,
                &item.location.space,
                path(),
                InventoryIssueReason::UninitializedInstance,
                Some(&item.id),
            );
        }
        if cycle_items.contains(&index) && !directly_contained.contains(&index) {
            inventory_issue(
                &mut issues,
                &item.location.space,
                path(),
                InventoryIssueReason::SelfContained,
                Some(&item.id),
            );
        }
    }
    issues
}
