use crate::board_geometry::read_geometry;
use crate::drop_command::DropCommand;
use crate::drop_result::{
    CurrentActor, DropIgnoredReason, DropRejectedReason, DropResult, InteractedActor,
    InteractedTarget, MovedActor,
};
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::interaction::{InteractionApply, apply as apply_interaction};
use crate::item_movement_hold::MovementHold;
use crate::outcome_execution::{InteractionVisit, OutcomeExecution};
use crate::outcome_result::OutcomeStatus;
use crate::read_interaction::{InteractionSelection, SelectedInteraction, select, visit_key};
use crate::release_movement::{ReleaseResult, release};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

enum DropPlan {
    Move {
        source_index: usize,
    },
    Swap {
        source_index: usize,
        target_index: usize,
    },
    Interaction {
        source_index: usize,
        target_index: usize,
        selected: Box<SelectedInteraction>,
    },
    Ignored,
    Rejected(DropRejectedReason),
}

fn read_plan(
    state: &CheckpointState,
    command: &DropCommand,
    config: &GameConfig,
) -> Result<DropPlan, EngineError> {
    let same_location = command.source_location() == command.target_location();
    // Strict tools retain the established same-cell no-op before revision admission.
    if matches!(command, DropCommand::Exact { .. }) && same_location {
        return Ok(DropPlan::Ignored);
    }
    let Some(source_index) = state
        .items
        .iter()
        .position(|item| item.id == command.source_id())
    else {
        return Ok(DropPlan::Rejected(DropRejectedReason::StaleSource));
    };
    let source = &state.items[source_index];
    let source_matches = match command {
        DropCommand::Semantic {
            source: reference, ..
        } => source.item_uid == reference.item_uid,
        DropCommand::Exact {
            source: reference, ..
        } => source.revision == reference.revision,
    };
    if !source_matches || source.location != *command.source_location() {
        return Ok(DropPlan::Rejected(DropRejectedReason::StaleSource));
    }
    if same_location {
        return Ok(DropPlan::Ignored);
    }
    let location = command.target_location();
    let Some(target_id) = command.target_id() else {
        if source.location.space != location.space {
            return Ok(DropPlan::Rejected(DropRejectedReason::InvalidTarget));
        }
        if state
            .items
            .iter()
            .any(|item| item.id != source.id && item.location == *location)
        {
            return Ok(DropPlan::Rejected(DropRejectedReason::Occupied));
        }
        if !read_geometry(state, &location.space, config)?.is_cell(&location.position) {
            return Ok(DropPlan::Rejected(DropRejectedReason::InvalidTarget));
        }
        return Ok(DropPlan::Move { source_index });
    };
    let Some(target_index) = state.items.iter().position(|item| item.id == target_id) else {
        return Ok(DropPlan::Rejected(DropRejectedReason::StaleTarget));
    };
    let target = &state.items[target_index];
    let target_matches = match command {
        DropCommand::Semantic { target: slot, .. } => slot
            .occupant
            .as_ref()
            .is_some_and(|reference| target.item_uid == reference.item_uid),
        DropCommand::Exact { target: slot, .. } => slot
            .occupant
            .as_ref()
            .is_some_and(|reference| target.revision == reference.revision),
    };
    if !target_matches || target.location != *location {
        return Ok(DropPlan::Rejected(DropRejectedReason::StaleTarget));
    }
    if source.location.space != target.location.space {
        return Ok(DropPlan::Rejected(DropRejectedReason::InvalidTarget));
    }
    Ok(match select(source, target, config)? {
        InteractionSelection::Selected(selected) => DropPlan::Interaction {
            source_index,
            target_index,
            selected: Box::new(selected),
        },
        InteractionSelection::NoMatchingRule => DropPlan::Swap {
            source_index,
            target_index,
        },
    })
}

fn rejected(command: &DropCommand, reason: DropRejectedReason) -> DropResult {
    DropResult::Reject {
        reason,
        item_id: command.source_id().to_owned(),
        target_item_id: command.target_id().map(str::to_owned),
    }
}

fn moved(before: &RuntimeItem, after: &RuntimeItem) -> MovedActor {
    MovedActor {
        item_id: after.id.clone(),
        revision: after.revision.clone(),
        previous_location: before.location.clone(),
        location: after.location.clone(),
    }
}

fn interacted(before: &RuntimeItem, state: &CheckpointState) -> InteractedActor {
    InteractedActor {
        item_id: before.id.clone(),
        previous_revision: before.revision.clone(),
        previous_location: before.location.clone(),
        current: state
            .items
            .iter()
            .find(|item| item.id == before.id)
            .map(CurrentActor::from),
    }
}

fn apply_plan(
    candidate: &mut RuntimeDraft,
    command: &DropCommand,
    plan: DropPlan,
    condition_snapshot: &CheckpointState,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<DropResult, EngineError> {
    Ok(match plan {
        DropPlan::Rejected(reason) => rejected(command, reason),
        DropPlan::Ignored => DropResult::Ignored {
            reason: DropIgnoredReason::SameLocation,
            item_id: command.source_id().to_owned(),
            location: command.source_location().clone(),
        },
        DropPlan::Move { source_index } => {
            let source = candidate.state.items[source_index].clone();
            let item = &mut candidate.state.items[source_index];
            item.revision = format!("revision:{}", identity.issue()?);
            item.location = command.target_location().clone();
            let actor = moved(&source, item);
            candidate
                .facts
                .push(EngineFact::Event(GameEvent::ItemPlaced {
                    item_id: item.id.clone(),
                    item_uid: item.item_uid.clone(),
                    origin_item_id: item.id.clone(),
                    previous_location: source.location.clone(),
                    location: item.location.clone(),
                }));
            DropResult::Move { actor }
        }
        DropPlan::Swap {
            source_index,
            target_index,
        } => {
            let source = candidate.state.items[source_index].clone();
            let target = candidate.state.items[target_index].clone();
            let source_revision = format!("revision:{}", identity.issue()?);
            let target_revision = format!("revision:{}", identity.issue()?);
            candidate.state.items[source_index].location = target.location.clone();
            candidate.state.items[source_index].revision = source_revision;
            candidate.state.items[target_index].location = source.location.clone();
            candidate.state.items[target_index].revision = target_revision;
            let result = DropResult::Swap {
                source: moved(&source, &candidate.state.items[source_index]),
                target: moved(&target, &candidate.state.items[target_index]),
            };
            candidate
                .facts
                .push(EngineFact::Event(GameEvent::ItemSwapped {
                    source_item_id: source.id.clone(),
                    source_item_uid: source.item_uid.clone(),
                    target_item_id: target.id.clone(),
                    target_item_uid: target.item_uid.clone(),
                    source_location: source.location.clone(),
                    target_location: target.location.clone(),
                }));
            result
        }
        DropPlan::Interaction {
            source_index,
            target_index,
            selected,
        } => {
            let source = candidate.state.items[source_index].clone();
            let target = candidate.state.items[target_index].clone();
            let execution =
                match OutcomeExecution::new().with_visit(visit_key(&source, &target, &selected)) {
                    InteractionVisit::Entered(execution) => execution,
                    InteractionVisit::Reentry { .. } => {
                        unreachable!("A fresh player interaction has no prior causal visit")
                    }
                };
            let fact_start = candidate.facts.len();
            match apply_interaction(
                candidate,
                InteractionApply {
                    condition_snapshot,
                    source: &source,
                    target: &target,
                    selected: &selected,
                },
                config,
                identity,
                &execution,
            )? {
                OutcomeStatus::Blocked(_) => rejected(command, DropRejectedReason::Blocked),
                OutcomeStatus::Applied | OutcomeStatus::Noop(_) => {
                    candidate.facts.insert(
                        fact_start,
                        EngineFact::Event(GameEvent::ItemInteracted {
                            space: source.location.space.clone(),
                            source_item_id: source.id.clone(),
                            source_item_uid: source.item_uid.clone(),
                            target_item_id: target.id.clone(),
                            target_item_uid: target.item_uid.clone(),
                            interaction_uid: selected.rule.uid.clone(),
                            on: selected.rule.on.as_str().to_owned(),
                            via: None,
                            target_location: None,
                        }),
                    );
                    DropResult::Interaction {
                        interaction_uid: selected.rule.uid,
                        on: selected.rule.on,
                        source: interacted(&source, &candidate.state),
                        target: InteractedTarget {
                            actor: interacted(&target, &candidate.state),
                            item_uid: target.item_uid.clone(),
                        },
                    }
                }
            }
        }
    })
}

fn catch_rejection(error: EngineError, command: &DropCommand) -> Result<DropResult, EngineError> {
    match error.into_outcome_block() {
        Ok(_) => Ok(rejected(command, DropRejectedReason::Blocked)),
        Err(error) => {
            if let ErrorKind::Domain(domain) = &error.kind
                && let DomainError::ItemNotFound { item_id, .. } = domain.as_ref()
            {
                return Ok(rejected(
                    command,
                    if item_id.as_deref() == command.target_id() {
                        DropRejectedReason::StaleTarget
                    } else {
                        DropRejectedReason::StaleSource
                    },
                ));
            }
            Err(error)
        }
    }
}

/// Hold release, participant admission and gameplay settle in one private candidate.
/// Ignored/rejected drops retain the original hold for the gesture owner's cleanup.
pub fn drop(
    draft: &mut RuntimeDraft,
    command: &DropCommand,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<DropResult, EngineError> {
    let mut candidate = RuntimeDraft {
        state: draft.state.clone(),
        facts: Vec::new(),
    };
    if let Some(hold_id) = command.movement_hold_id()
        && let ReleaseResult::Noop(_) = release(
            &mut candidate,
            &MovementHold {
                item_id: command.source_id().to_owned(),
                hold_id: hold_id.to_owned(),
            },
        )
    {
        return Ok(rejected(command, DropRejectedReason::StaleSource));
    }
    let attempted = read_plan(&candidate.state, command, config).and_then(|plan| {
        apply_plan(
            &mut candidate,
            command,
            plan,
            &draft.state,
            config,
            identity,
        )
    });
    let result = match attempted {
        Ok(result) => result,
        Err(error) => catch_rejection(error, command)?,
    };
    match &result {
        DropResult::Move { .. } | DropResult::Swap { .. } | DropResult::Interaction { .. } => {
            draft.state = candidate.state;
            draft.facts.extend(candidate.facts);
        }
        DropResult::Ignored { .. } | DropResult::Reject { .. } => (),
    }
    Ok(result)
}
