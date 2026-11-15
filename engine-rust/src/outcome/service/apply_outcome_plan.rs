use crate::condition::evaluate_condition_context;
use crate::counter::CounterNumber;
use crate::counter_change::{apply_prepared, prepare_change};
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_random::WorldRandom;
use crate::game_runtime::RuntimeDraft;
use crate::outcome_program::{
    ChanceRoll, Destination, DropSubject, InventoryOwner, NamedDestination, NamedSpace, Outcome,
    OutcomeEntry, OutputGroup, OutputTable, SpaceTarget,
};
use crate::outcome_result::{OutcomeBlockReason, OutcomeContextFailure, OutcomeStatus};
use crate::prepared_outcome::{
    DropDestination, DropTarget, Placement, PreparedTable, ResolvedItemDrop, ResolvedMove,
    ResolvedOutcome, ResolvedSelfDrop, TableContext,
};
use crate::runtime_identity::RuntimeIdAllocator;
use crate::runtime_item::RuntimeItem;
use std::rc::Rc;

fn gate(
    uid: Option<&u32>,
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
    config: &GameConfig,
) -> Result<bool, EngineError> {
    match uid {
        None => Ok(true),
        Some(uid) => evaluate_condition_context(
            config,
            snapshot,
            context.definition_uid,
            context.subject,
            uid,
            context.context_runtime,
            context.origin,
        ),
    }
}

fn destination(
    value: Option<&Destination>,
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
) -> Result<Option<DropDestination>, EngineError> {
    Ok(match value {
        None => None,
        Some(Destination::Previous) => Some(DropDestination::Previous {
            space: snapshot.previous_space,
        }),
        Some(Destination::Named(NamedDestination::Parent)) => Some(DropDestination::Parent {
            origin_space: context.origin.space,
        }),
        Some(Destination::Named(NamedDestination::Space { space_uid })) => {
            Some(DropDestination::Space {
                space_uid: *space_uid,
            })
        }
        Some(Destination::Named(NamedDestination::Inventory { space_uid, owner })) => {
            let owner_is_self = matches!(owner, InventoryOwner::SelfOnly);
            let owner_item_id = if owner_is_self {
                context.subject.id
            } else {
                *context.interaction_target_id.ok_or_else(|| {
                    EngineError::domain(
                        DomainError::OutcomeContextMissing {
                            item_id: context.subject.id,
                            reason: OutcomeContextFailure::MissingInteractionTarget,
                        },
                        "Interaction target context is missing.",
                    )
                })?
            };
            Some(DropDestination::Inventory {
                owner_item_id,
                space_uid: *space_uid,
                owner_is_self,
            })
        }
    })
}

fn admit_counter(
    counter_uid: &u32,
    item_id: Option<u64>,
    config: &GameConfig,
) -> Result<(), EngineError> {
    if config.counter_uids.contains(counter_uid) {
        return Ok(());
    }
    Err(EngineError::domain(
        DomainError::CounterMissing {
            item_id,
            counter_uid: *counter_uid,
        },
        "Counter is missing from the project catalog.",
    ))
}

fn resolve_group(
    values: &[OutcomeEntry],
    resolved: &mut Vec<ResolvedOutcome>,
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
    config: &GameConfig,
    random: &mut WorldRandom,
) -> Result<(), EngineError> {
    for value in values {
        if !gate(value.available.as_ref(), snapshot, context, config)? {
            continue;
        }
        let subject = context.subject;
        let outcome = match &value.outcome {
            Outcome::CounterTransfer { counter_uid } => {
                admit_counter(counter_uid, None, config)?;
                ResolvedOutcome::CounterTransfer {
                    owner_item_id: subject.id,
                    counter_uid: *counter_uid,
                }
            }
            Outcome::Counter { counter_uid, delta } => {
                admit_counter(counter_uid, Some(subject.id), config)?;
                ResolvedOutcome::Counter {
                    item_id: subject.id,
                    item_uid: subject.item_uid,
                    counter_uid: *counter_uid,
                    delta: *delta,
                }
            }
            Outcome::Time { time } => ResolvedOutcome::Time(*time),
            Outcome::Atmosphere {
                atmosphere_uid,
                duration,
            } => ResolvedOutcome::Atmosphere {
                space: context.origin.space,
                atmosphere_uid: *atmosphere_uid,
                duration: *duration,
            },
            Outcome::Playlist { playlist_uid } => ResolvedOutcome::Playlist {
                playlist_uid: *playlist_uid,
            },
            Outcome::Remove => ResolvedOutcome::Remove {
                owner_item_id: subject.id,
            },
            Outcome::Replace { item_uid } => ResolvedOutcome::Replace {
                owner_item_id: subject.id,
                item_uid: *item_uid,
            },
            Outcome::Move { target } => {
                if context.interaction_target_id.is_some() {
                    return Err(EngineError::new(
                        ErrorKind::InvalidRuntime,
                        "Move is unavailable in Apply/Receive branches.",
                    ));
                }
                ResolvedOutcome::Move(ResolvedMove {
                    owner_item_id: subject.id,
                    owner_item_uid: subject.item_uid,
                    target: target.clone(),
                })
            }
            Outcome::Order {
                production_uid,
                target,
            } => ResolvedOutcome::Order(crate::order_outcome::resolve(
                snapshot,
                context,
                production_uid,
                target,
                config,
            )?),
            Outcome::Item {
                subject: drop_subject,
                placement,
                destination: authored_destination,
            } => {
                let destination = destination(authored_destination.as_ref(), snapshot, context)?;
                let placement = match placement {
                    crate::outcome_program::Placement::Drop => Placement::Drop,
                    crate::outcome_program::Placement::Random => Placement::Random,
                };
                match drop_subject {
                    DropSubject::SelfOnly => ResolvedOutcome::SelfDrop(ResolvedSelfDrop {
                        owner_item_id: subject.id,
                        placement,
                        destination,
                    }),
                    DropSubject::Item {
                        item_uid,
                        quantity,
                        target,
                    } => ResolvedOutcome::Item(ResolvedItemDrop {
                        item_uid: *item_uid,
                        quantity: random.inclusive(quantity.min, quantity.max)?,
                        placement,
                        destination,
                        target: target.as_ref().map(|target| DropTarget {
                            space_uid: target.space_uid,
                            position: target.position.clone(),
                        }),
                    }),
                }
            }
            Outcome::Space { space } => match space {
                SpaceTarget::Previous => {
                    let Some(space) = snapshot.previous_space else {
                        continue;
                    };
                    ResolvedOutcome::Space {
                        space,
                        space_uid: None,
                    }
                }
                SpaceTarget::Named(NamedSpace::Space { space_uid }) => ResolvedOutcome::Space {
                    space: 0,
                    space_uid: Some(*space_uid),
                },
                SpaceTarget::Named(NamedSpace::Inventory { space_uid }) => {
                    ResolvedOutcome::Inventory {
                        owner_item_id: subject.id,
                        space_uid: *space_uid,
                    }
                }
            },
            Outcome::SpaceReset {
                target_space_uid,
                space_uid,
            } => ResolvedOutcome::SpaceReset {
                space: context.origin.space,
                space_uid: *space_uid,
                target_space_uid: *target_space_uid,
            },
        };
        resolved.push(outcome);
    }
    Ok(())
}

fn resolve_rolls(
    rolls: &[ChanceRoll],
    resolved: &mut Vec<ResolvedOutcome>,
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
    config: &GameConfig,
    random: &mut WorldRandom,
) -> Result<(), EngineError> {
    for roll in rolls {
        if roll.chance == 1.0 || (roll.chance != 0.0 && random.next_f64() < roll.chance) {
            resolve_group(&roll.outcome, resolved, snapshot, context, config, random)?;
        }
    }
    Ok(())
}

pub fn prepare_table<'snapshot>(
    snapshot: &'snapshot CheckpointState,
    context: &TableContext<'_>,
    plan: &OutputTable,
    config: &GameConfig,
    random: &mut WorldRandom,
) -> Result<PreparedTable<'snapshot>, EngineError> {
    let mut outcomes = Vec::new();
    match plan {
        OutputTable::Sequence { outcome } => {
            resolve_group(outcome, &mut outcomes, snapshot, context, config, random)?
        }
        OutputTable::Roll { roll } => {
            resolve_rolls(roll, &mut outcomes, snapshot, context, config, random)?
        }
        OutputTable::RollSet { sets } => {
            let mut eligible = Vec::new();
            let mut total = 0.0;
            for set in sets {
                if gate(set.available.as_ref(), snapshot, context, config)? {
                    total += set.weight;
                    eligible.push((set, total));
                }
            }
            let selected = match eligible.as_slice() {
                [] => None,
                [(set, _)] => Some(*set),
                _ => {
                    let ticket = random.next_between(0.0, total);
                    eligible
                        .iter()
                        .find_map(|(set, max)| (*max > ticket).then_some(*set))
                }
            };
            if let Some(selected) = selected {
                match &selected.group {
                    OutputGroup::Sequence { outcome } => {
                        resolve_group(outcome, &mut outcomes, snapshot, context, config, random)?
                    }
                    OutputGroup::Roll { roll } => {
                        resolve_rolls(roll, &mut outcomes, snapshot, context, config, random)?
                    }
                }
            }
        }
    }
    Ok(PreparedTable {
        condition_snapshot: snapshot,
        origin: context.origin.clone(),
        placement_origin: context.placement_origin.clone(),
        origin_item_id: context.subject.id,
        outcomes,
    })
}
fn apply_counter(
    draft: &mut RuntimeDraft,
    item_id: &u64,
    item_uid: &u32,
    counter_uid: &u32,
    delta: CounterNumber,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator,
) -> Result<OutcomeStatus, EngineError> {
    let Some(index) = draft.find_item_slot(item_id, Some(item_uid)) else {
        return Ok(OutcomeStatus::Accepted);
    };
    if let Some(change) = prepare_change(
        &draft.state.items[index],
        counter_uid,
        delta,
        config,
        identity,
    )? {
        let fact = apply_prepared(&mut Rc::make_mut(&mut draft.state.items)[index], change);
        draft.facts.push(fact);
    }
    Ok(OutcomeStatus::Accepted)
}

/// An unconditional one-leaf Counter has no sibling writes, Conditions or draws to pin.
/// The same Counter owner completes admission before its write; larger tables keep their savepoint.
pub(crate) fn try_apply_counter_pulse(
    draft: &mut RuntimeDraft,
    owner_index: usize,
    plan: &OutputTable,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator,
) -> Result<bool, EngineError> {
    let OutputTable::Sequence { outcome: outcomes } = plan else {
        return Ok(false);
    };
    let [
        OutcomeEntry {
            available: None,
            outcome: Outcome::Counter { counter_uid, delta },
        },
    ] = outcomes.as_slice()
    else {
        return Ok(false);
    };
    let owner = &draft.state.items[owner_index];
    // Table preparation admits the captured Self Counter before checking the live origin.
    admit_counter(counter_uid, Some(owner.id), config)?;
    if draft.state.contains_space(&owner.location.space)
        && let Some(change) = prepare_change(owner, counter_uid, *delta, config, identity)?
    {
        let fact = apply_prepared(
            &mut Rc::make_mut(&mut draft.state.items)[owner_index],
            change,
        );
        draft.facts.push(fact);
    }
    Ok(true)
}
/// One table bounds its direct Move evaluations; contact branches contain no Move.
pub fn execute_table(
    draft: &mut RuntimeDraft,
    table: &PreparedTable<'_>,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator,
    random: &mut WorldRandom,
) -> Result<OutcomeStatus, EngineError> {
    let mut remaining_moves = 128;
    let mut replacement: Option<crate::lifecycle_outcome::Replacement> = None;
    for outcome in &table.outcomes {
        if !draft.state.contains_space(&table.origin.space) {
            break;
        }
        if !draft.state.contains_space(&table.placement_origin.space) {
            continue;
        }
        let applied: Result<OutcomeStatus, EngineError> = (|| {
            match outcome {
                ResolvedOutcome::CounterTransfer {
                    owner_item_id,
                    counter_uid,
                } => {
                    let Some(receipt) = &replacement else {
                        return Ok(OutcomeStatus::Accepted);
                    };
                    if receipt.source.id != *owner_item_id {
                        return Ok(OutcomeStatus::Accepted);
                    }
                    let Some(counter) = receipt
                        .source
                        .counters
                        .as_ref()
                        .and_then(|counters| counters.get(counter_uid))
                    else {
                        return Ok(OutcomeStatus::Accepted);
                    };
                    let Some(index) = draft.find_item_slot(&receipt.successor_id, None) else {
                        return Ok(OutcomeStatus::Accepted);
                    };
                    let successor = &draft.state.items[index];
                    successor.assert_available()?;
                    if successor
                        .counters
                        .as_ref()
                        .and_then(|counters| counters.get(counter_uid))
                        != Some(counter)
                    {
                        Rc::make_mut(&mut draft.state.items)[index]
                            .counters
                            .get_or_insert_default()
                            .insert(*counter_uid, counter.clone());
                    }
                }
                ResolvedOutcome::Counter {
                    item_id,
                    item_uid,
                    counter_uid,
                    delta,
                } => {
                    return apply_counter(
                        draft,
                        item_id,
                        item_uid,
                        counter_uid,
                        *delta,
                        config,
                        identity,
                    );
                }
                ResolvedOutcome::Time(time) => draft.state.time = *time,
                ResolvedOutcome::Playlist { playlist_uid } => {
                    draft.state.current_playlist_uid = Some(*playlist_uid)
                }
                ResolvedOutcome::Atmosphere {
                    space,
                    atmosphere_uid,
                    duration,
                } => {
                    if draft.state.contains_space(space) {
                        crate::atmosphere::transition(
                            &mut draft.state,
                            space,
                            atmosphere_uid,
                            *duration,
                            config,
                        )?;
                    }
                }
                ResolvedOutcome::Remove { owner_item_id } => {
                    return crate::lifecycle_outcome::remove_self(draft, owner_item_id, config);
                }
                ResolvedOutcome::Replace {
                    owner_item_id,
                    item_uid,
                } => {
                    let (status, receipt) = crate::lifecycle_outcome::replace_self(
                        draft,
                        owner_item_id,
                        item_uid,
                        config,
                        identity,
                    )?;
                    if receipt.is_some() {
                        replacement = receipt;
                    }
                    return Ok(status);
                }
                ResolvedOutcome::Order(order) => {
                    return crate::order_outcome::apply(
                        draft,
                        order,
                        table.condition_snapshot,
                        config,
                        identity,
                    );
                }
                ResolvedOutcome::Move(movement) => {
                    return crate::move_outcome::apply(
                        draft,
                        movement,
                        table.condition_snapshot,
                        config,
                        identity,
                        random,
                        &mut remaining_moves,
                    );
                }
                ResolvedOutcome::Item(drop) => {
                    return crate::drop_outcome::apply_item(
                        draft,
                        crate::drop_outcome::ItemDropApply {
                            outcome: drop,
                            origin: &table.placement_origin,
                            origin_item_id: &table.origin_item_id,
                        },
                        config,
                        identity,
                        random,
                    );
                }
                ResolvedOutcome::SelfDrop(drop) => {
                    return crate::drop_outcome::apply_self(
                        draft,
                        drop,
                        &table.placement_origin,
                        config,
                        identity,
                        random,
                    );
                }
                ResolvedOutcome::Space { space, space_uid } => {
                    if let Some(uid) = space_uid {
                        let resolved = match crate::resolve_space_instance::resolve(
                            draft, uid, None, config, identity,
                        )? {
                            crate::resolve_space_instance::SpaceResolution::Resolved(resolved) => {
                                resolved
                            }
                            crate::resolve_space_instance::SpaceResolution::OwnerRetired {
                                ..
                            } => unreachable!("A global Space has no Item owner"),
                        };
                        draft.state.current_space = resolved.space;
                        draft.facts.extend(resolved.facts);
                    } else if draft.state.contains_space(space) {
                        draft.state.current_space = *space;
                    }
                }
                ResolvedOutcome::Inventory {
                    owner_item_id,
                    space_uid,
                } => {
                    match crate::resolve_space_instance::resolve(
                        draft,
                        space_uid,
                        Some(owner_item_id),
                        config,
                        identity,
                    )? {
                        crate::resolve_space_instance::SpaceResolution::Resolved(resolved) => {
                            draft.state.current_space = resolved.space;
                            draft.facts.extend(resolved.facts);
                        }
                        crate::resolve_space_instance::SpaceResolution::OwnerRetired { .. } => {
                            return Ok(OutcomeStatus::Accepted);
                        }
                    }
                }
                ResolvedOutcome::SpaceReset {
                    space,
                    space_uid,
                    target_space_uid,
                } => {
                    let target = match target_space_uid {
                        Some(uid) => draft.state.find_space(0, *uid),
                        None => draft.state.space(space),
                    }
                    .map(|row| row.id)
                    .ok_or_else(|| {
                        EngineError::blocked(
                            OutcomeBlockReason::SpaceNotFound {
                                space: target_space_uid.is_none().then_some(*space),
                                space_uid: *target_space_uid,
                            },
                            "Reset target Space is missing.",
                        )
                    })?;
                    let facts =
                        crate::space_reset::reset(draft, &target, space_uid, config, identity)?;
                    draft.facts.extend(facts);
                }
            }
            Ok(OutcomeStatus::Accepted)
        })();
        match applied {
            Ok(OutcomeStatus::Blocked(cause)) => return Ok(OutcomeStatus::Blocked(cause)),
            Err(error) => return error.into_outcome_block().map(OutcomeStatus::Blocked),
            Ok(OutcomeStatus::Accepted) => (),
        }
    }
    Ok(OutcomeStatus::Accepted)
}
/// Ordinary Item triggers share their author, Self and both origins. Specialized interaction
/// branches prepare their separate contexts through the same public table operations.
pub fn apply_outcome_plan(
    draft: &mut RuntimeDraft,
    snapshot: &CheckpointState,
    owner: &RuntimeItem,
    plan: &OutputTable,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator,
    random: &mut WorldRandom,
) -> Result<OutcomeStatus, EngineError> {
    let context = TableContext {
        definition_uid: &owner.item_uid,
        subject: owner,
        origin: &owner.location,
        placement_origin: &owner.location,
        context_runtime: snapshot,
        interaction_target_id: None,
    };
    let table = prepare_table(snapshot, &context, plan, config, random)?;
    execute_table(draft, &table, config, identity, random)
}
