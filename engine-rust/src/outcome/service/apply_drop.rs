use std::collections::{HashMap, HashSet};

use crate::board_geometry::{BoardGeometry, read_geometry};
use crate::create_runtime_item::create;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_random::{SeededRandom, seed_ticket};
use crate::game_runtime::RuntimeDraft;
use crate::interaction::{InteractionApply, apply as apply_interaction};
use crate::item_location::{BoardLocation, BoardScope, Position};
use crate::outcome_execution::{BudgetAdmission, InteractionVisit, OutcomeExecution};
use crate::outcome_result::OutcomeStatus;
use crate::outcome_result::{
    DropDestinationFailure, OutcomeBlock, OutcomeBlockReason, OutcomeNoop,
};
use crate::prepared_outcome::{
    DropDestination, DropTarget, Placement, ResolvedItemDrop, ResolvedSelfDrop,
};
use crate::read_interaction::{InteractionSelection, select, visit_key};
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

fn distance(left: &Position, right: &Position) -> u128 {
    u128::from(left.x.abs_diff(right.x)) + u128::from(left.y.abs_diff(right.y))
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
            free.sort_by_key(|position| {
                (distance(position, &origin.position), position.y, position.x)
            });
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
                    .min_by_key(|(_, position)| {
                        (distance(position, origin), position.y, position.x)
                    })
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
    Ok((
        BoardLocation {
            scope: BoardScope::Board,
            space,
            position,
        },
        facts,
    ))
}

fn owns_destination(state: &CheckpointState, owner_id: &str, space: &str) -> bool {
    let mut owners = HashMap::new();
    for item in &state.items {
        if let Some(bindings) = &item.inventories {
            for space in bindings.values() {
                owners.entry(space.as_str()).or_insert(item);
            }
        }
    }
    let mut current_space = space;
    let mut seen = HashSet::new();
    while let Some(owner) = owners.get(current_space) {
        if owner.id == owner_id {
            return true;
        }
        if !seen.insert(owner.id.as_str()) {
            return false;
        }
        current_space = &owner.location.space;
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

/// Complete quantity placement precedes one ordinary contact of the first fresh identity.
pub struct ItemDropApply<'a> {
    pub outcome: &'a ResolvedItemDrop,
    pub origin: &'a BoardLocation,
    pub origin_item_id: &'a str,
    pub condition_snapshot: &'a CheckpointState,
}

pub fn apply_item(
    draft: &mut RuntimeDraft,
    props: ItemDropApply<'_>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    random: &mut SeededRandom,
    execution: &OutcomeExecution,
) -> Result<OutcomeStatus, EngineError> {
    let ItemDropApply {
        outcome: drop,
        origin,
        origin_item_id,
        condition_snapshot,
    } = props;
    if matches!(&drop.destination, Some(DropDestination::Inventory { owner_item_id, owner_is_self: true, .. })
        if !draft.state.items.iter().any(|item| item.id == *owner_item_id))
    {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: match &drop.destination {
                Some(DropDestination::Inventory { owner_item_id, .. }) => owner_item_id.clone(),
                _ => unreachable!("Only an Inventory Self destination can retire"),
            },
        }));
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
    let target = drop.target.as_ref().and_then(|_| {
        draft
            .state
            .items
            .iter()
            .find(|item| item.location == origin)
            .cloned()
    });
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
    let mut first_id = None;
    for position in positions {
        let item = create(
            &drop.item_uid,
            BoardLocation {
                scope: BoardScope::Board,
                space: origin.space.clone(),
                position,
            },
            config,
            identity,
        )?;
        first_id.get_or_insert_with(|| item.id.clone());
        draft.facts.push(spawned_event(&item, origin_item_id));
        draft.state.items.push(item);
    }
    // TS expands this Item's spawn plan before its destination-initialization receipts.
    draft.facts.extend(initialization);
    let Some(target) = target else {
        return Ok(OutcomeStatus::Applied);
    };
    let source = draft
        .state
        .items
        .iter()
        .find(|item| Some(&item.id) == first_id.as_ref())
        .cloned()
        .expect("The complete fresh cohort was just placed");
    let selected = match select(&source, &target, config)? {
        InteractionSelection::Selected(selected) => selected,
        InteractionSelection::NoMatchingRule => return Ok(OutcomeStatus::Applied),
    };
    let child = match execution.with_visit(visit_key(&source, &target, &selected)) {
        InteractionVisit::Entered(child) => child,
        InteractionVisit::Reentry { .. } => return Ok(OutcomeStatus::Applied),
    };
    match execution.admit() {
        BudgetAdmission::Exhausted => return Ok(OutcomeStatus::Applied),
        BudgetAdmission::Admitted => (),
    }
    let child = child.with_interaction_seed(seed_ticket(random.next_f64()));
    let fact_start = draft.facts.len();
    match apply_interaction(
        draft,
        InteractionApply {
            condition_snapshot,
            source: &source,
            target: &target,
            selected: &selected,
        },
        config,
        identity,
        &child,
    )? {
        OutcomeStatus::Blocked(cause) => Err(EngineError::blocked(
            OutcomeBlockReason::ItemOutcomeInteractionUnavailable {
                cause: Box::new(cause),
            },
            "Positioned Item interaction was rejected.",
        )),
        OutcomeStatus::Applied | OutcomeStatus::Noop(_) => {
            draft.facts.insert(
                fact_start,
                EngineFact::Event(GameEvent::ItemInteracted {
                    space: source.location.space,
                    source_item_id: source.id,
                    source_item_uid: source.item_uid,
                    target_item_id: target.id,
                    target_item_uid: target.item_uid,
                    interaction_uid: selected.rule.uid,
                    on: selected.rule.on.as_str().to_owned(),
                    target_location: Some(target.location),
                    via: Some("placement".into()),
                }),
            );
            Ok(OutcomeStatus::Applied)
        }
    }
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
    let Some(owner) = draft
        .state
        .items
        .iter()
        .find(|item| item.id == drop.owner_item_id)
        .cloned()
    else {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: drop.owner_item_id.clone(),
        }));
    };
    let (origin, initialization) = destination(
        draft,
        drop.destination.as_ref(),
        None,
        origin,
        &drop.placement,
        config,
        identity,
    )?;
    if owns_destination(&draft.state, &owner.id, &origin.space) {
        return Err(destination_unavailable(
            Some(&owner.id),
            DropDestinationFailure::SelfInventory,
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
        scope: BoardScope::Board,
        space: origin.space,
        position,
    };
    let live = draft
        .state
        .items
        .iter_mut()
        .find(|item| item.id == owner.id)
        .expect("Relocation does not retire its owner");
    live.location = location.clone();
    live.revision = format!("revision:{}", identity.issue()?);
    draft.facts.extend(initialization);
    draft.facts.push(EngineFact::Event(GameEvent::ItemPlaced {
        item_id: owner.id.clone(),
        item_uid: owner.item_uid,
        origin_item_id: owner.id,
        previous_location: owner.location,
        location,
    }));
    Ok(OutcomeStatus::Applied)
}
