use std::rc::Rc;

use crate::board_geometry::read_geometry;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_random::{SeededRandom, seed_ticket};
use crate::game_runtime::RuntimeDraft;
use crate::interaction::{InteractionApply, apply as apply_interaction};
use crate::item_location::BoardLocation;
use crate::item_query::Selector;
use crate::move_failure::MoveFailure;
use crate::move_path::{MoveGoal, MovePlan, MoveTarget, read_move_path};
use crate::outcome_result::OutcomeBlockReason;
use crate::outcome_result::OutcomeStatus;
use crate::prepared_outcome::ResolvedMove;
use crate::read_interaction::{InteractionSelection, select};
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
    remaining_moves: &mut u16,
) -> Result<OutcomeStatus, EngineError> {
    let population = draft.item_population();
    let Some(owner_index) = population.find_slot(&draft.state.items, &movement.owner_item_id, None)
    else {
        return Ok(OutcomeStatus::Accepted);
    };
    // Exact subject admission checks the first ID occurrence before availability or draws.
    if draft.state.items[owner_index].item_uid != movement.owner_item_uid {
        return Ok(OutcomeStatus::Accepted);
    }
    let source = draft.state.items[owner_index].clone();
    source.assert_available()?;
    if *remaining_moves == 0 {
        return Ok(OutcomeStatus::Accepted);
    }
    *remaining_moves -= 1;
    let ticket = random.next_f64();
    let geometry = read_geometry(&draft.state, &source.location.space, config)?;
    let origin = &source.location.position;
    // Wander retains neighboring claims, including held orthogonals that block diagonals.
    let local: Vec<_> = population
        .ordinals_in_space(&source.location.space)
        .iter()
        .map(|&ordinal| &draft.state.items[ordinal])
        .filter(|item| {
            item.id != source.id
                && (movement.target.is_some()
                    || (item.location.position.x.abs_diff(origin.x) <= 1
                        && item.location.position.y.abs_diff(origin.y) <= 1))
        })
        .collect();
    let mut endpoints = Vec::new();
    for target in &local {
        if !target.is_available() {
            continue;
        }
        let selected = if let Some(selector) = &movement.target {
            let definition = config.items.get(&target.item_uid).ok_or_else(|| {
                EngineError::domain(
                    DomainError::ItemNotFound {
                        item_id: Some(target.id.clone()),
                        item_uid: Some(target.item_uid.clone()),
                    },
                    "Move target definition is missing.",
                )
            })?;
            match selector {
                Selector::Any => true,
                Selector::Item { item_uid } => *item_uid == target.item_uid,
                Selector::Group { group_uid } => definition.groups.contains(group_uid),
            }
        } else {
            matches!(
                select(&source, target, config)?,
                InteractionSelection::Selected(_)
            )
        };
        if selected {
            endpoints.push(MoveTarget {
                item_id: target.id.clone(),
                position: target.location.position.clone(),
            });
        }
    }
    let claims: Vec<_> = local
        .iter()
        .map(|item| item.location.position.clone())
        .collect();
    let goal = if movement.target.is_some() {
        MoveGoal::Nearest {
            targets: &endpoints,
        }
    } else {
        MoveGoal::Wander {
            contacts: &endpoints,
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
        let live = &mut Rc::make_mut(&mut draft.state.items)[owner_index];
        live.location = location.clone();
        live.revision = format!("revision:{}", identity.issue()?);
        draft.facts.push(moved);
        draft.facts.push(EngineFact::Event(GameEvent::ItemPlaced {
            item_id: source.id.clone(),
            item_uid: source.item_uid.clone(),
            origin_item_id: source.id.clone(),
            previous_location: source.location.clone(),
            location,
        }));
        return Ok(OutcomeStatus::Accepted);
    };
    // A nearby endpoint may alias an earlier distant occurrence in the original Space.
    // Global ID lookup could instead select an alias from a different Space.
    let target = population
        .ordinals_in_space(&source.location.space)
        .iter()
        .map(|&ordinal| &draft.state.items[ordinal])
        .find(|item| item.id == contact_id)
        .cloned()
        .ok_or_else(|| blocked(&source, MoveFailure::NoRoute))?;
    let selected = match select(&source, &target, config)? {
        InteractionSelection::Selected(selected) => selected,
        InteractionSelection::NoMatchingRule => {
            return Err(blocked(&source, MoveFailure::NoInteraction));
        }
    };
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
    )? {
        OutcomeStatus::Blocked(cause) => Err(EngineError::blocked(
            cause.reason,
            "Move interaction was rejected.",
        )),
        OutcomeStatus::Accepted => {
            draft.facts.insert(fact_start, moved);
            draft.facts.insert(
                fact_start + 1,
                EngineFact::Event(GameEvent::ItemInteracted {
                    space: source.location.space.clone(),
                    source_item_id: source.id.clone(),
                    source_item_uid: source.item_uid.clone(),
                    target_item_id: target.id.clone(),
                    target_item_uid: target.item_uid.clone(),
                    interaction_uid: selected.rule.uid,
                    on: selected.rule.on.as_str().to_owned(),
                    target_location: Some(target.location.clone()),
                    via: Some("move".into()),
                }),
            );
            Ok(OutcomeStatus::Accepted)
        }
    }
}
