use crate::outcome_program::OrderTarget;

use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::outcome_result::OutcomeStatus;
use crate::outcome_result::{OutcomeBlock, OutcomeBlockReason};
use crate::prepared_outcome::{ResolvedOrder, TableContext};
use crate::production_job::{LineConditionContext, start_line_in};
use crate::runtime_identity::RuntimeIdAllocator;

/// Query candidates are exact captured identities. Later mutation cannot add a successor.
pub fn resolve(
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
    production_uid: &u32,
    target: &OrderTarget,
    config: &GameConfig,
) -> Result<ResolvedOrder, EngineError> {
    let (self_item_id, item_uid, mut candidates) = match target {
        OrderTarget::SelfOnly => (
            Some(context.subject.id),
            &context.subject.item_uid,
            vec![context.subject.clone()],
        ),
        OrderTarget::Query { item_uid, distance } => {
            let candidates = snapshot
                .items
                .iter()
                .filter(|item| {
                    item.item_uid == *item_uid && distance.matches(context.origin, &item.location)
                })
                .cloned()
                .collect();
            (None, item_uid, candidates)
        }
    };
    if config
        .items
        .get(item_uid)
        .and_then(|item| item.production.as_ref())
        .is_none_or(|production| {
            !production
                .lines
                .iter()
                .any(|line| line.uid == *production_uid)
        })
    {
        return Err(EngineError::domain(
            DomainError::OrderReference {
                item_uid: item_uid.to_owned(),
                production_uid: production_uid.to_owned(),
            },
            format!("Item {item_uid} has no Production {production_uid}."),
        ));
    }
    candidates.sort_by(|left, right| {
        let distance = |item: &crate::runtime_item::RuntimeItem| {
            item.location
                .position
                .x
                .abs_diff(context.origin.position.x)
                .max(item.location.position.y.abs_diff(context.origin.position.y))
        };
        distance(left)
            .cmp(&distance(right))
            .then_with(|| left.location.position.y.cmp(&right.location.position.y))
            .then_with(|| left.location.position.x.cmp(&right.location.position.x))
            .then_with(|| left.id.cmp(&right.id))
    });
    let condition_context_runtime = self_item_id
        .as_ref()
        .map(|_| context.context_runtime.clone());
    Ok(ResolvedOrder {
        self_item_id,
        production_uid: production_uid.to_owned(),
        candidates,
        condition_context_runtime,
    })
}

/// Only ordinary busy/unavailable start refusal advances to another captured candidate.
pub fn apply(
    draft: &mut RuntimeDraft,
    outcome: &ResolvedOrder,
    condition_snapshot: &CheckpointState,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator,
) -> Result<OutcomeStatus, EngineError> {
    if outcome
        .self_item_id
        .as_ref()
        .is_some_and(|id| draft.find_item_slot(id, None).is_none())
    {
        return Ok(OutcomeStatus::Accepted);
    }
    for candidate in &outcome.candidates {
        if draft
            .find_item_slot(&candidate.id, None)
            .is_none_or(|slot| draft.state.items[slot].item_uid != candidate.item_uid)
        {
            continue;
        }
        let context = LineConditionContext {
            snapshot: condition_snapshot,
            subject: candidate,
            origin: &candidate.location,
            context_runtime: outcome
                .condition_context_runtime
                .as_ref()
                .unwrap_or(condition_snapshot),
        };
        match start_line_in(
            draft,
            &candidate.id,
            &outcome.production_uid,
            config,
            identity,
            Some(&context),
        ) {
            Ok(_) => return Ok(OutcomeStatus::Accepted),
            Err(error)
                if matches!(&error.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
                    DomainError::Blocked(OutcomeBlockReason::JobOwnerBusy { .. } | OutcomeBlockReason::ItemHeld { .. })
                    | DomainError::LineRunUnavailable { .. }
                )) => {}
            Err(error) => return Err(error),
        }
    }
    Ok(OutcomeStatus::Blocked(OutcomeBlock::new(
        OutcomeBlockReason::OrderUnavailable {
            production_uid: outcome.production_uid,
        },
        "No captured Production candidate can start.",
    )))
}
