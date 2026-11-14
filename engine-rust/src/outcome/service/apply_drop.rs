use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use crate::board_geometry::{BoardGeometry, read_geometry};
use crate::create_runtime_item::create;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::item_location::{BoardLocation, Position};
use crate::outcome_result::OutcomeStatus;
use crate::outcome_result::{DropDestinationFailure, OutcomeBlock, OutcomeBlockReason};
use crate::placement_order::compare_position;
use crate::prepared_outcome::{
    DropDestination, DropTarget, Placement, ResolvedItemDrop, ResolvedSelfDrop,
};
use crate::resolve_space_instance::SpaceResolution;
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

fn destination_unavailable(
    owner_id: Option<&str>,
    reason: DropDestinationFailure,
    message: &str,
) -> EngineError {
    EngineError::blocked(
        OutcomeBlockReason::DropDestinationUnavailable {
            owner_item_id: owner_id.map(str::to_owned),
            reason,
        },
        message,
    )
}

struct PlacementRequest<'a> {
    item_uid: &'a str,
    origin: &'a BoardLocation,
    quantity: u64,
    placement: &'a Placement,
}

fn random_index(random: &mut SeededRandom, length: usize) -> usize {
    let choices =
        f64::from(u32::try_from(length).expect("An admitted Board has at most 4096 cells"));
    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "A draw in [0, 1) times the admitted Board's at most 4096 cells is nonnegative and usize-representable; floor is intentional."
    )]
    let index = (random.next_f64() * choices).floor() as usize;
    index.min(length - 1)
}

/// Capacity is admitted before random origins or identities. Every random origin includes
/// occupied enabled cells and then delegates ordinary nearest-free selection.
fn locations(
    geometry: &BoardGeometry,
    request: PlacementRequest<'_>,
    occupied: &HashSet<(u64, u64)>,
    random: &mut SeededRandom,
) -> Result<Vec<Position>, EngineError> {
    let PlacementRequest {
        item_uid,
        origin,
        quantity,
        placement,
    } = request;
    let board = geometry.cells();
    let mut free: Vec<_> = board
        .iter()
        .filter(|position| !occupied.contains(&(position.x, position.y)))
        .cloned()
        .collect();
    if quantity > free.len() as u64 {
        return Err(EngineError::blocked(
            OutcomeBlockReason::PlacementUnavailable {
                item_uid: item_uid.to_owned(),
                space: origin.space.clone(),
                placement: placement.clone(),
                quantity,
                remaining_quantity: quantity - free.len() as u64,
            },
            "board:full",
        ));
    }
    let quantity = usize::try_from(quantity)
        .expect("Complete capacity admission bounds quantity by an allocated Vec length");
    match placement {
        Placement::Drop => {
            free.sort_by(|left, right| compare_position(left, right, &origin.position));
            free.truncate(quantity);
            Ok(free)
        }
        Placement::Random => {
            let mut placed = Vec::new();
            for _ in 0..quantity {
                let origin = &board[random_index(random, board.len())];
                let nearest = free
                    .iter()
                    .enumerate()
                    .min_by(|(_, left), (_, right)| compare_position(left, right, origin))
                    .map(|(index, _)| index)
                    .expect("Complete capacity was admitted");
                placed.push(free.remove(nearest));
            }
            Ok(placed)
        }
    }
}

fn destination(
    draft: &mut RuntimeDraft,
    destination: Option<&DropDestination>,
    target: Option<&DropTarget>,
    origin: &BoardLocation,
    placement: &Placement,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(BoardLocation, Vec<EngineFact>), EngineError> {
    let (space, facts) = if let Some(target) = target {
        let resolved = match crate::resolve_space_instance::resolve(
            draft,
            &target.space_uid,
            None,
            config,
            identity,
        )? {
            SpaceResolution::Resolved(resolved) => resolved,
            SpaceResolution::OwnerRetired { .. } => {
                unreachable!("A global Space has no Item owner")
            }
        };
        (resolved.space, resolved.facts)
    } else {
        match destination {
            None => return Ok((origin.clone(), Vec::new())),
            Some(DropDestination::Parent { origin_space }) => {
                let owner = draft
                    .state
                    .items
                    .iter()
                    .find(|item| {
                        item.inventories.as_ref().is_some_and(|bindings| {
                            bindings.values().any(|space| space == origin_space)
                        })
                    })
                    .ok_or_else(|| {
                        destination_unavailable(
                            None,
                            DropDestinationFailure::MissingOwner,
                            "missing-owner",
                        )
                    })?;
                return Ok((owner.location.clone(), Vec::new()));
            }
            Some(DropDestination::Previous { space }) => (
                space.clone().ok_or_else(|| {
                    destination_unavailable(
                        None,
                        DropDestinationFailure::MissingPrevious,
                        "missing-previous",
                    )
                })?,
                Vec::new(),
            ),
            Some(DropDestination::Space { space_uid }) => {
                let resolved = match crate::resolve_space_instance::resolve(
                    draft, space_uid, None, config, identity,
                )? {
                    SpaceResolution::Resolved(resolved) => resolved,
                    SpaceResolution::OwnerRetired { .. } => {
                        unreachable!("A global Space has no Item owner")
                    }
                };
                (resolved.space, resolved.facts)
            }
            Some(DropDestination::Inventory {
                owner_item_id,
                space_uid,
                ..
            }) => {
                if !draft
                    .state
                    .items
                    .iter()
                    .any(|item| item.id == *owner_item_id)
                {
                    return Err(destination_unavailable(
                        Some(owner_item_id),
                        DropDestinationFailure::MissingOwner,
                        "missing-owner",
                    ));
                }
                let resolved = match crate::resolve_space_instance::resolve(
                    draft,
                    space_uid,
                    Some(owner_item_id),
                    config,
                    identity,
                )? {
                    SpaceResolution::Resolved(resolved) => resolved,
                    SpaceResolution::OwnerRetired { owner_item_id } => {
                        return Err(destination_unavailable(
                            Some(&owner_item_id),
                            DropDestinationFailure::MissingOwner,
                            "missing-owner",
                        ));
                    }
                };
                (resolved.space, resolved.facts)
            }
        }
    };
    let position = if *placement == Placement::Random {
        origin.position.clone()
    } else if let Some(target) = target {
        target.position.clone()
    } else {
        let geometry = read_geometry(&draft.state, &space, config)?;
        Position {
            x: geometry.width / 2,
            y: geometry.height / 2,
        }
    };
    Ok((BoardLocation { space, position }, facts))
}

fn owns_destination(state: &CheckpointState, owner: &RuntimeItem, space: &str) -> bool {
    if owner.inventories.is_none() {
        return false;
    }
    let mut owners = HashMap::new();
    for (index, item) in state.items.iter().enumerate() {
        if let Some(bindings) = &item.inventories {
            for space in bindings.values() {
                owners.entry(space.as_str()).or_insert(index);
            }
        }
    }
    let mut current_space = space;
    let mut seen = HashSet::new();
    while let Some(&index) = owners.get(current_space) {
        let candidate = &state.items[index];
        // Distinct same-ID occurrences can coexist in an unpublished candidate.
        // Only this exact immutable Item object receives the hypothetical move.
        if candidate.shares_fields(owner) {
            return true;
        }
        if !seen.insert(index) {
            return false;
        }
        current_space = &candidate.location.space;
    }
    false
}

fn spawned_event(item: &RuntimeItem, origin_item_id: &str) -> EngineFact {
    EngineFact::Event(GameEvent::ItemSpawned {
        item_id: item.id.clone(),
        item_uid: item.item_uid.clone(),
        origin_item_id: origin_item_id.to_owned(),
        location: item.location.clone(),
    })
}

/// A Drop creates the complete quantity without invoking an addressed occupant's interaction.
pub struct ItemDropApply<'a> {
    pub outcome: &'a ResolvedItemDrop,
    pub origin: &'a BoardLocation,
    pub origin_item_id: &'a str,
}

pub fn apply_item(
    draft: &mut RuntimeDraft,
    props: ItemDropApply<'_>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    random: &mut SeededRandom,
) -> Result<OutcomeStatus, EngineError> {
    let ItemDropApply {
        outcome: drop,
        origin,
        origin_item_id,
    } = props;
    if matches!(&drop.destination, Some(DropDestination::Inventory { owner_item_id, owner_is_self: true, .. })
        if !draft.state.items.iter().any(|item| item.id == *owner_item_id))
    {
        return Ok(OutcomeStatus::Accepted);
    }
    if drop.quantity == 0 {
        return Err(EngineError::new(
            ErrorKind::InvalidRuntime,
            "Drop quantity must be positive.",
        ));
    }
    let (origin, initialization) = destination(
        draft,
        drop.destination.as_ref(),
        drop.target.as_ref(),
        origin,
        &drop.placement,
        config,
        identity,
    )?;
    if !config.items.contains_key(&drop.item_uid) {
        return Err(EngineError::domain(
            DomainError::ItemNotFound {
                item_id: None,
                item_uid: Some(drop.item_uid.clone()),
            },
            "Drop Item definition is missing.",
        ));
    }
    let geometry = read_geometry(&draft.state, &origin.space, config)?;
    let occupied = draft
        .state
        .items
        .iter()
        .filter(|item| item.location.space == origin.space)
        .map(|item| (item.location.position.x, item.location.position.y))
        .collect();
    let positions = locations(
        &geometry,
        PlacementRequest {
            item_uid: &drop.item_uid,
            origin: &origin,
            quantity: drop.quantity,
            placement: &drop.placement,
        },
        &occupied,
        random,
    )?;
    draft.invalidate_item_population();
    for position in positions {
        let item = create(
            &drop.item_uid,
            BoardLocation {
                space: origin.space.clone(),
                position,
            },
            config,
            identity,
        )?;
        draft.facts.push(spawned_event(&item, origin_item_id));
        Rc::make_mut(&mut draft.state.items).push(item);
    }
    // TS expands this Item's spawn plan before its destination-initialization receipts.
    draft.facts.extend(initialization);
    Ok(OutcomeStatus::Accepted)
}

/// Relocation preserves exact identity, work and Inventory bindings; its own cell is available.
pub fn apply_self(
    draft: &mut RuntimeDraft,
    drop: &ResolvedSelfDrop,
    origin: &BoardLocation,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    random: &mut SeededRandom,
) -> Result<OutcomeStatus, EngineError> {
    if !draft
        .state
        .items
        .iter()
        .any(|item| item.id == drop.owner_item_id)
    {
        return Ok(OutcomeStatus::Accepted);
    }
    let (origin, initialization) = destination(
        draft,
        drop.destination.as_ref(),
        None,
        origin,
        &drop.placement,
        config,
        identity,
    )?;
    // Destination initialization may revise bindings or retire identities. Ordinary
    // relocation reads the first current owner after those effects, then admits its hold.
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == drop.owner_item_id)
        .cloned()
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(drop.owner_item_id.clone()),
                    item_uid: None,
                },
                "The relocation Item does not exist.",
            )
        })?;
    owner.assert_available()?;
    if owns_destination(&draft.state, &owner, &origin.space) {
        return Err(destination_unavailable(
            Some(&owner.id),
            DropDestinationFailure::SelfInventory {
                item_uid: owner.item_uid.clone(),
                placement: drop.placement.clone(),
            },
            "self-inventory",
        ));
    }
    let geometry = read_geometry(&draft.state, &origin.space, config)?;
    let occupied = draft
        .state
        .items
        .iter()
        .filter(|item| item.id != owner.id && item.location.space == origin.space)
        .map(|item| (item.location.position.x, item.location.position.y))
        .collect();
    let position = locations(
        &geometry,
        PlacementRequest {
            item_uid: &owner.item_uid,
            origin: &origin,
            quantity: 1,
            placement: &drop.placement,
        },
        &occupied,
        random,
    )
    .map_err(|error| match error.into_outcome_block() {
        Ok(
            cause @ OutcomeBlock {
                reason: OutcomeBlockReason::PlacementUnavailable { .. },
                ..
            },
        ) => destination_unavailable(
            Some(&owner.id),
            DropDestinationFailure::Full {
                cause: Box::new(cause),
            },
            "full",
        ),
        Ok(cause) => cause.into(),
        Err(error) => error,
    })?
    .remove(0);
    let location = BoardLocation {
        space: origin.space,
        position,
    };
    draft.facts.extend(initialization);
    commit_relocation(draft, &owner, location, identity)?;

    Ok(OutcomeStatus::Accepted)
}

// Self Drop and explicit fixture transfer share the exact surviving-identity mutation.
fn commit_relocation(
    draft: &mut RuntimeDraft,
    owner: &RuntimeItem,
    location: BoardLocation,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    let index = draft
        .find_item_slot(&owner.id, None)
        .expect("Relocation does not retire its owner");
    let unique = draft
        .prepared_item_population()
        .is_some_and(|population| population.has_unique_ids(draft.state.items.len()));
    let mut moved = owner.clone();
    moved.location = location.clone();
    moved.revision = format!("revision:{}", identity.issue()?);
    let mut topology_changed = owner.location.space != location.space;
    let items = Rc::make_mut(&mut draft.state.items);
    // TS maps every exact ID to the first owner's complete payload. Prepared
    // uniqueness retains the scalar path without building an index for one move.
    if !unique {
        for alias in &mut items[index + 1..] {
            if alias.id == owner.id {
                topology_changed |= alias.location.space != location.space;
                *alias = moved.clone();
            }
        }
    }
    items[index] = moved;
    if topology_changed {
        draft.invalidate_item_population();
    }
    draft.facts.push(EngineFact::Event(GameEvent::ItemPlaced {
        item_id: owner.id.clone(),
        item_uid: owner.item_uid.clone(),
        origin_item_id: owner.id.clone(),
        previous_location: owner.location.clone(),
        location,
    }));
    Ok(())
}

/// Recorded Studio fixture transfer never initializes Spaces or invokes gameplay contact.
pub fn relocate_exact(
    draft: &mut RuntimeDraft,
    item_id: &str,
    location: &BoardLocation,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<RuntimeItem, EngineError> {
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == item_id)
        .cloned()
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(item_id.to_owned()),
                    item_uid: None,
                },
                "The fixture Item does not exist.",
            )
        })?;
    owner.assert_available()?;
    if owns_destination(&draft.state, &owner, &location.space) {
        return Err(EngineError::domain(
            DomainError::ExactPlacementUnavailable {
                reason: "inventory:self",
            },
            "inventory:self",
        ));
    }
    let geometry = read_geometry(&draft.state, &location.space, config)?;
    if !geometry.is_cell(&location.position)
        || draft
            .state
            .items
            .iter()
            .any(|item| item.id != item_id && item.location == *location)
    {
        return Err(EngineError::domain(
            DomainError::ExactPlacementUnavailable {
                reason: "board:full",
            },
            "board:full",
        ));
    }
    commit_relocation(draft, &owner, location.clone(), identity)?;
    Ok(owner)
}
