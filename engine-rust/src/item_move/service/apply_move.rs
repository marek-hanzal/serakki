use crate::board_geometry::read_geometry;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_random::{SeededRandom, seed_ticket};
use crate::game_runtime::RuntimeDraft;
use crate::interaction::{InteractionApply, apply as apply_interaction};
use crate::item_location::{BoardLocation, BoardScope};
use crate::item_query::Selector;
use crate::move_failure::MoveFailure;
use crate::move_path::{MoveGoal, MovePlan, MoveTarget, read_move_path};
use crate::outcome_execution::{BudgetAdmission, InteractionVisit, OutcomeExecution};
use crate::outcome_result::OutcomeStatus;
use crate::outcome_result::{OutcomeBlockReason, OutcomeNoop};
use crate::prepared_outcome::ResolvedMove;
use crate::read_interaction::{InteractionSelection, select, visit_key};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

fn blocked(source: &RuntimeItem, reason: MoveFailure) -> EngineError {
    EngineError::blocked(
        OutcomeBlockReason::MoveBlocked {
            item_id: source.id.clone(),
            item_uid: source.item_uid.clone(),
            reason,
        },
        reason.as_str(),
    )
}

/// Each invocation re-queries live local targets, routes once, and grants only its selected contact.
pub fn apply(
    draft: &mut RuntimeDraft,
    movement: &ResolvedMove,
    condition_snapshot: &CheckpointState,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    random: &mut SeededRandom,
    execution: &OutcomeExecution,
) -> Result<OutcomeStatus, EngineError> {
    let Some(owner_index) = draft.state.items.iter().position(|item| {
        item.id == movement.owner_item_id && item.item_uid == movement.owner_item_uid
    }) else {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: movement.owner_item_id.clone(),
        }));
    };
    let source = draft.state.items[owner_index].clone();
    if source.movement_hold_id.is_some() {
        return Err(blocked(&source, MoveFailure::Held));
    }
    match execution.admit() {
        BudgetAdmission::Exhausted => return Ok(OutcomeStatus::Noop(OutcomeNoop::BudgetExhausted)),
        BudgetAdmission::Admitted => (),
    }
    let ticket = random.next_f64();
    let geometry = read_geometry(&draft.state, &source.location.space, config)?;
    let local: Vec<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.id != source.id && item.location.space == source.location.space)
        .collect();
    let mut targets = Vec::new();
    let mut contacts = Vec::new();
    for target in &local {
        let candidate = MoveTarget {
            item_id: target.id.clone(),
            position: target.location.position.clone(),
        };
        if let Some(selector) = &movement.target {
            let definition = config.items.get(&target.item_uid).ok_or_else(|| {
                EngineError::domain(
                    DomainError::ItemNotFound {
                        item_id: Some(target.id.clone()),
                        item_uid: Some(target.item_uid.clone()),
                    },
                    "Move target definition is missing.",
                )
            })?;
            let matches = match selector {
                Selector::Any => true,
                Selector::Item { item_uid } => *item_uid == target.item_uid,
                Selector::Group { group } => definition.groups.contains(group),
            };
            if matches {
                targets.push(candidate);
            }
        } else if target
            .location
            .position
            .x
            .abs_diff(source.location.position.x)
            <= 1
            && target
                .location
                .position
                .y
                .abs_diff(source.location.position.y)
                <= 1
            && matches!(
                select(&source, target, config)?,
                InteractionSelection::Selected(_)
            )
        {
            contacts.push(candidate);
        }
    }
    let claims: Vec<_> = local
        .iter()
        .map(|item| item.location.position.clone())
        .collect();
    let goal = if movement.target.is_some() {
        MoveGoal::Nearest { targets: &targets }
    } else {
        MoveGoal::Wander {
            contacts: &contacts,
        }
    };
    let step = match read_move_path(&geometry, &source.location.position, &claims, goal) {
        MovePlan::Target { step, .. } => step,
        MovePlan::Wander { steps, .. } => {
            if steps.is_empty() {
                return Err(blocked(&source, MoveFailure::NoRoute));
            }
            let mut step_random =
                SeededRandom::new(&format!("serakki:move-step:v1:{}", seed_ticket(ticket)));
            let choices = f64::from(
                u8::try_from(steps.len()).expect("One Move step has at most eight neighbors"),
            );
            #[expect(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                reason = "A draw in [0, 1) times at most eight neighbors is nonnegative and usize-representable; floor is intentional."
            )]
            let index = (step_random.next_f64() * choices).floor() as usize;
            let index = index.min(steps.len() - 1);
            steps[index].clone()
        }
        MovePlan::Blocked { .. } => return Err(blocked(&source, MoveFailure::NoRoute)),
    };
    if !geometry.is_cell(&step.position) {
        return Err(blocked(&source, MoveFailure::NoRoute));
    }
    let location = BoardLocation {
        scope: BoardScope::Board,
        space: source.location.space.clone(),
        position: step.position,
    };
    let moved = EngineFact::Event(GameEvent::ItemMoved {
        item_id: source.id.clone(),
        item_uid: source.item_uid.clone(),
        previous_location: source.location.clone(),
        location: location.clone(),
    });
    let Some(contact_id) = step.contact_item_id else {
        let live = &mut draft.state.items[owner_index];
        live.location = location.clone();
        live.revision = format!("revision:{}", identity.issue()?);
        draft.facts.push(moved);
        draft.facts.push(EngineFact::Event(GameEvent::ItemPlaced {
            item_id: source.id.clone(),
            item_uid: source.item_uid,
            origin_item_id: source.id,
            previous_location: source.location,
            location,
        }));
        return Ok(OutcomeStatus::Applied);
    };
    let target = local
        .iter()
        .find(|item| item.id == contact_id)
        .cloned()
        .cloned()
        .ok_or_else(|| blocked(&source, MoveFailure::NoRoute))?;
    let selected = match select(&source, &target, config)? {
        InteractionSelection::Selected(selected) => selected,
        InteractionSelection::NoMatchingRule => {
            return Err(blocked(&source, MoveFailure::NoInteraction));
        }
    };
    let mut child = match execution.with_visit(visit_key(&source, &target, &selected)) {
        InteractionVisit::Entered(child) => child,
        InteractionVisit::Reentry { key } => {
            return Ok(OutcomeStatus::Noop(OutcomeNoop::InteractionReentry { key }));
        }
    };
    // A placement ancestry supplies a new draw at each nested contact, not one retained choice.
    if execution.interaction_seed.is_some() {
        child = child.with_interaction_seed(seed_ticket(random.next_f64()));
    }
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
            cause.reason,
            "Move interaction was rejected.",
        )),
        OutcomeStatus::Applied | OutcomeStatus::Noop(_) => {
            draft.facts.insert(fact_start, moved);
            draft.facts.insert(
                fact_start + 1,
                EngineFact::Event(GameEvent::ItemInteracted {
                    space: source.location.space,
                    source_item_id: source.id,
                    source_item_uid: source.item_uid,
                    target_item_id: target.id,
                    target_item_uid: target.item_uid,
                    interaction_uid: selected.rule.uid,
                    on: selected.rule.on.as_str().to_owned(),
                    target_location: Some(target.location),
                    via: Some("move".into()),
                }),
            );
            Ok(OutcomeStatus::Applied)
        }
    }
}
