use serde::Deserialize;
use serde_json::Value;

use crate::condition::evaluate_condition_context;
use crate::counter::{CounterNumber, CounterState};
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::prepared_outcome::{
    DropDestination, DropTarget, Placement, PreparedTable, ResolvedItemDrop, ResolvedMove,
    ResolvedOutcome, ResolvedSelfDrop, TableContext,
};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

use crate::outcome_result::{OutcomeContextFailure, OutcomeNoop, OutcomeStatus};

#[derive(Deserialize)]
struct Quantity {
    min: u64,
    max: u64,
}

fn invalid(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(
        ErrorKind::InvalidRuntime,
        format!("TS-admitted Outcome data is invalid: {error}."),
    )
}
fn text<'a>(value: &'a Value, key: &str) -> Result<&'a str, EngineError> {
    value[key]
        .as_str()
        .ok_or_else(|| invalid(format!("{key} is missing")))
}
fn optional_text<'a>(value: &'a Value, key: &str) -> Result<Option<&'a str>, EngineError> {
    match value.get(key) {
        None => Ok(None),
        Some(Value::String(value)) => Ok(Some(value)),
        _ => Err(invalid(format!("{key} is not a UID"))),
    }
}
fn gate(
    entry: &Value,
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
    config: &GameConfig,
) -> Result<bool, EngineError> {
    match optional_text(entry, "available")? {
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
fn select_group<'a>(
    plan: &'a Value,
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
    config: &GameConfig,
    random: &mut SeededRandom,
) -> Result<Option<&'a Value>, EngineError> {
    match text(plan, "type")? {
        "sequence" | "roll" => Ok(Some(plan)),
        "roll-set" => {
            let sets = plan["sets"]
                .as_array()
                .ok_or_else(|| invalid("Weighted sets are missing"))?;
            let mut eligible = Vec::new();
            for set in sets {
                if gate(set, snapshot, context, config)? {
                    eligible.push(set);
                }
            }
            if eligible.len() <= 1 {
                return Ok(eligible.first().copied());
            }
            let mut total = 0.0;
            let mut weighted = Vec::new();
            for set in &eligible {
                let weight = set["weight"]
                    .as_f64()
                    .filter(|w| w.is_finite() && *w >= 1.0 && w.fract() == 0.0)
                    .ok_or_else(|| invalid("Set weight is invalid"))?;
                total += weight;
                weighted.push((*set, total));
            }
            if !total.is_finite() {
                return Err(invalid("Total weight is not finite"));
            }
            let ticket = random.next_between(0.0, total);
            Ok(weighted
                .into_iter()
                .find_map(|(set, max)| (ticket < max).then_some(set))
                .or_else(|| eligible.last().copied()))
        }
        kind => Err(invalid(format!("Unknown plan {kind}"))),
    }
}
fn placement(value: &Value) -> Result<Placement, EngineError> {
    match value.get("placement").and_then(Value::as_str) {
        None | Some("drop") => Ok(Placement::Drop),
        Some("random") => Ok(Placement::Random),
        _ => Err(invalid("Placement is invalid")),
    }
}
fn destination(
    value: &Value,
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
) -> Result<Option<DropDestination>, EngineError> {
    let Some(value) = value.get("destination") else {
        return Ok(None);
    };
    if value.as_str() == Some("previous") {
        return Ok(Some(DropDestination::Previous {
            space: snapshot.previous_space.clone(),
        }));
    }
    Ok(Some(match text(value, "type")? {
        "space" => DropDestination::Space {
            space_uid: text(value, "spaceUid")?.to_owned(),
        },
        "inventory" => {
            let owner_is_self = match text(value, "owner")? {
                "self" => true,
                "interaction-target" => false,
                _ => return Err(invalid("Inventory owner is invalid")),
            };
            let owner_item_id = if owner_is_self {
                context.subject.id.as_str()
            } else {
                context.interaction_target_id.ok_or_else(|| {
                    EngineError::domain(
                        DomainError::OutcomeContextMissing {
                            item_id: context.subject.id.clone(),
                            reason: OutcomeContextFailure::MissingInteractionTarget,
                        },
                        "Interaction target context is missing.",
                    )
                })?
            };
            DropDestination::Inventory {
                owner_item_id: owner_item_id.to_owned(),
                space_uid: text(value, "spaceUid")?.to_owned(),
                owner_is_self,
            }
        }
        _ => return Err(invalid("Drop destination is invalid")),
    }))
}
fn quantity(value: &Value, random: &mut SeededRandom) -> Result<u64, EngineError> {
    let value: Quantity = serde_json::from_value(value.clone()).map_err(invalid)?;
    if value.min == 0 || value.min > value.max || value.max > 9_007_199_254_740_991 {
        return Err(invalid("Drop quantity is invalid"));
    }
    if value.min == value.max {
        return Ok(value.min);
    }
    let width = value
        .max
        .checked_sub(value.min)
        .and_then(|v| v.checked_add(1))
        .ok_or_else(|| invalid("Quantity range overflow"))?;
    #[expect(
        clippy::cast_precision_loss,
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "Positive safe-integer bounds prove width <= 2^53 - 1, exactly representable in f64; a nonnegative bounded draw is intentionally floored and clamped."
    )]
    let offset = (random.next_f64() * width as f64).floor() as u64;
    Ok(value.min + offset.min(width - 1))
}
fn resolve_group(
    values: &Value,
    resolved: &mut Vec<ResolvedOutcome>,
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
    config: &GameConfig,
    random: &mut SeededRandom,
) -> Result<(), EngineError> {
    for value in values
        .as_array()
        .ok_or_else(|| invalid("Ordered leaves are missing"))?
    {
        if !gate(value, snapshot, context, config)? {
            continue;
        }
        let subject = context.subject;
        let outcome = match text(value, "type")? {
            "counter" => {
                let counter_uid = text(value, "counterUid")?;
                if config.items.get(&subject.item_uid).is_none_or(|item| {
                    !item
                        .counters
                        .iter()
                        .any(|counter| counter.uid == counter_uid)
                }) || subject
                    .counters
                    .as_ref()
                    .is_none_or(|counters| !counters.contains_key(counter_uid))
                {
                    return Err(EngineError::domain(
                        DomainError::CounterMissing {
                            item_id: subject.id.clone(),
                            counter_uid: counter_uid.to_owned(),
                        },
                        format!("Self Counter {counter_uid} is missing."),
                    ));
                }
                ResolvedOutcome::Counter {
                    item_id: subject.id.clone(),
                    item_uid: subject.item_uid.clone(),
                    counter_uid: counter_uid.to_owned(),
                    delta: serde_json::from_value(value["delta"].clone()).map_err(invalid)?,
                }
            }
            "time" => ResolvedOutcome::Time(
                serde_json::from_value(value["time"].clone()).map_err(invalid)?,
            ),
            "atmosphere" => ResolvedOutcome::Atmosphere {
                space: context.origin.space.clone(),
                atmosphere_uid: text(value, "atmosphereUid")?.to_owned(),
                duration: value["duration"]
                    .as_f64()
                    .ok_or_else(|| invalid("Atmosphere duration is missing"))?,
            },
            "playlist" => ResolvedOutcome::Playlist {
                playlist_uid: optional_text(value, "playlistUid")?.map(str::to_owned),
            },
            "remove" => ResolvedOutcome::Remove {
                owner_item_id: subject.id.clone(),
            },
            "replace" => ResolvedOutcome::Replace {
                owner_item_id: subject.id.clone(),
                item_uid: text(value, "itemUid")?.to_owned(),
            },
            "move" => {
                if context.interaction_target_id.is_some() {
                    return Err(invalid("Move is unavailable in Apply/Receive branches"));
                }
                ResolvedOutcome::Move(ResolvedMove {
                    owner_item_id: subject.id.clone(),
                    owner_item_uid: subject.item_uid.clone(),
                    target: value
                        .get("target")
                        .map(|v| serde_json::from_value(v.clone()).map_err(invalid))
                        .transpose()?,
                })
            }
            "order" => ResolvedOutcome::Order(crate::order_outcome::resolve(
                snapshot, context, value, config,
            )?),
            "item" => {
                let placement = placement(value)?;
                let destination = destination(value, snapshot, context)?;
                match text(value, "subject")? {
                    "self" => ResolvedOutcome::SelfDrop(ResolvedSelfDrop {
                        owner_item_id: subject.id.clone(),
                        placement,
                        destination,
                    }),
                    "item" => {
                        let target = value
                            .get("target")
                            .map(|target| {
                                Ok::<_, EngineError>(DropTarget {
                                    space_uid: text(target, "spaceUid")?.to_owned(),
                                    position: serde_json::from_value(
                                        serde_json::json!({"x":target["x"],"y":target["y"]}),
                                    )
                                    .map_err(invalid)?,
                                })
                            })
                            .transpose()?;
                        ResolvedOutcome::Item(ResolvedItemDrop {
                            item_uid: text(value, "itemUid")?.to_owned(),
                            quantity: quantity(&value["quantity"], random)?,
                            placement,
                            destination,
                            target,
                        })
                    }
                    _ => return Err(invalid("Drop Self namespace is invalid")),
                }
            }
            "space" => {
                let space = &value["space"];
                if space.as_str() == Some("previous") {
                    let Some(space) = snapshot.previous_space.clone() else {
                        continue;
                    };
                    ResolvedOutcome::Space {
                        space,
                        space_uid: None,
                    }
                } else {
                    let space_uid = text(space, "spaceUid")?.to_owned();
                    match text(space, "type")? {
                        "space" => ResolvedOutcome::Space {
                            space: crate::resolve_space_instance::instance_id(&space_uid, None),
                            space_uid: Some(space_uid),
                        },
                        "inventory" => ResolvedOutcome::Inventory {
                            owner_item_id: subject.id.clone(),
                            space_uid,
                        },
                        _ => return Err(invalid("Space destination is invalid")),
                    }
                }
            }
            "space-reset" => ResolvedOutcome::SpaceReset {
                space: optional_text(value, "targetSpaceUid")?.map_or_else(
                    || context.origin.space.clone(),
                    |uid| crate::resolve_space_instance::instance_id(uid, None),
                ),
                space_uid: text(value, "spaceUid")?.to_owned(),
            },
            kind => return Err(invalid(format!("Unknown Outcome {kind}"))),
        };
        resolved.push(outcome);
    }
    Ok(())
}
/// Capture the complete selected table before applying a single sibling. Condition facts,
/// author namespace, exact Self and placement anchor have separate ownership.
pub fn prepare_table<'snapshot>(
    snapshot: &'snapshot CheckpointState,
    context: &TableContext<'_>,
    plan: &Value,
    config: &GameConfig,
    random: &mut SeededRandom,
) -> Result<PreparedTable<'snapshot>, EngineError> {
    let mut outcomes = Vec::new();
    if let Some(selected) = select_group(plan, snapshot, context, config, random)? {
        match text(selected, "type")? {
            "sequence" => resolve_group(
                &selected["outcome"],
                &mut outcomes,
                snapshot,
                context,
                config,
                random,
            )?,
            "roll" => {
                for roll in selected["roll"]
                    .as_array()
                    .ok_or_else(|| invalid("Rolls are missing"))?
                {
                    let chance = roll["chance"]
                        .as_f64()
                        .filter(|v| v.is_finite() && (0.0..=1.0).contains(v))
                        .ok_or_else(|| invalid("Chance is invalid"))?;
                    if chance == 1.0 || random.next_f64() < chance {
                        resolve_group(
                            &roll["outcome"],
                            &mut outcomes,
                            snapshot,
                            context,
                            config,
                            random,
                        )?;
                    }
                }
            }
            _ => return Err(invalid("Selected group is invalid")),
        }
    }
    Ok(PreparedTable {
        condition_snapshot: snapshot,
        origin: context.origin.clone(),
        placement_origin: context.placement_origin.clone(),
        origin_item_id: context.subject.id.clone(),
        outcomes,
    })
}
fn apply_counter(
    draft: &mut RuntimeDraft,
    item_id: &str,
    item_uid: &str,
    counter_uid: &str,
    delta: CounterNumber,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<OutcomeStatus, EngineError> {
    let Some(item) = draft
        .state
        .items
        .iter_mut()
        .find(|item| item.id == item_id && item.item_uid == item_uid)
    else {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: item_id.to_owned(),
        }));
    };
    let definition = config.items.get(item_uid).and_then(|item| {
        item.counters
            .iter()
            .find(|counter| counter.uid == counter_uid)
    });
    let previous = item
        .counters
        .as_ref()
        .and_then(|values| values.get(counter_uid));
    let (Some(definition), Some(previous)) = (definition, previous) else {
        return Err(EngineError::domain(
            DomainError::CounterMissing {
                item_id: item_id.to_owned(),
                counter_uid: counter_uid.to_owned(),
            },
            "Self Counter is missing.",
        ));
    };
    let value = (previous.value.hundredths() + delta.hundredths()).clamp(
        definition
            .min
            .map_or(-100_000_000, CounterNumber::hundredths),
        definition
            .max
            .map_or(100_000_000, CounterNumber::hundredths),
    );
    if value == previous.value.hundredths() {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::Unchanged));
    }
    let previous = previous.clone();
    let state = CounterState {
        value: CounterNumber::from_hundredths(value)?,
    };
    item.counters
        .as_mut()
        .expect("Counter map admitted")
        .insert(counter_uid.to_owned(), state.clone());
    item.revision = format!("revision:{}", identity.issue()?);
    draft
        .facts
        .push(EngineFact::Event(GameEvent::CounterChanged {
            item_id: item_id.to_owned(),
            item_uid: item_uid.to_owned(),
            counter_uid: counter_uid.to_owned(),
            previous,
            state,
        }));
    Ok(OutcomeStatus::Applied)
}
/// One table bounds its direct Move evaluations; contact branches contain no Move.
pub fn execute_table(
    draft: &mut RuntimeDraft,
    table: &PreparedTable<'_>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    random: &mut SeededRandom,
) -> Result<OutcomeStatus, EngineError> {
    let mut remaining_moves = 128;
    let mut changed = false;
    let mut noop = OutcomeNoop::Unchanged;
    for outcome in &table.outcomes {
        if !draft
            .state
            .space_uid_by_instance
            .contains_key(&table.origin.space)
        {
            noop = OutcomeNoop::OriginRetired {
                space: table.origin.space.clone(),
            };
            break;
        }
        if !draft
            .state
            .space_uid_by_instance
            .contains_key(&table.placement_origin.space)
        {
            noop = OutcomeNoop::PlacementOriginRetired {
                space: table.placement_origin.space.clone(),
            };
            continue;
        }
        // These domain operations already return their precise Applied/Noop status. Only
        // the remaining direct writes need a predecessor for state/fact change detection.
        let before = match outcome {
            ResolvedOutcome::Counter { .. }
            | ResolvedOutcome::Item(_)
            | ResolvedOutcome::SelfDrop(_)
            | ResolvedOutcome::Move(_)
            | ResolvedOutcome::Order(_)
            | ResolvedOutcome::Remove { .. }
            | ResolvedOutcome::Replace { .. } => None,
            ResolvedOutcome::Time(_)
            | ResolvedOutcome::Playlist { .. }
            | ResolvedOutcome::Atmosphere { .. }
            | ResolvedOutcome::Space { .. }
            | ResolvedOutcome::Inventory { .. }
            | ResolvedOutcome::SpaceReset { .. } => Some(draft.state.clone()),
        };
        let facts_before = draft.facts.len();
        let applied: Result<OutcomeStatus, EngineError> = (|| {
            match outcome {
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
                    draft.state.current_playlist_uid = playlist_uid.clone()
                }
                ResolvedOutcome::Atmosphere {
                    space,
                    atmosphere_uid,
                    duration,
                } => {
                    if draft.state.space_uid_by_instance.contains_key(space) {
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
                    return crate::lifecycle_outcome::replace_self(
                        draft,
                        owner_item_id,
                        item_uid,
                        config,
                        identity,
                    );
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
                        draft.facts.extend(resolved.facts);
                    }
                    if draft.state.space_uid_by_instance.contains_key(space) {
                        draft.state.current_space = space.clone();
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
                        crate::resolve_space_instance::SpaceResolution::OwnerRetired {
                            owner_item_id,
                        } => {
                            return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
                                item_id: owner_item_id,
                            }));
                        }
                    }
                }
                ResolvedOutcome::SpaceReset { space, space_uid } => {
                    let facts =
                        crate::space_reset::reset(draft, space, space_uid, None, config, identity)?;
                    draft.facts.extend(facts);
                }
            }
            let before = before.expect("Only direct writes reach inferred Outcome status");
            Ok(
                if draft.state != before || draft.facts.len() != facts_before {
                    OutcomeStatus::Applied
                } else {
                    OutcomeStatus::Noop(OutcomeNoop::Unchanged)
                },
            )
        })();
        match applied {
            Ok(OutcomeStatus::Blocked(cause)) => return Ok(OutcomeStatus::Blocked(cause)),
            Err(error) => return error.into_outcome_block().map(OutcomeStatus::Blocked),
            Ok(OutcomeStatus::Applied) => changed = true,
            Ok(OutcomeStatus::Noop(reason)) => noop = reason,
        }
    }
    Ok(if changed {
        OutcomeStatus::Applied
    } else {
        OutcomeStatus::Noop(noop)
    })
}
/// Ordinary Item triggers share their author, Self and both origins. Specialized interaction
/// branches prepare their separate contexts through the same public table operations.
pub fn apply_outcome_plan(
    draft: &mut RuntimeDraft,
    snapshot: &CheckpointState,
    owner: &RuntimeItem,
    plan: &Value,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    random: &mut SeededRandom,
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
