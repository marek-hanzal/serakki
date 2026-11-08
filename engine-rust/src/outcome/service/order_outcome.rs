use serde_json::Value;

use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::identity_order::compare;
use crate::item_location::Distance;
use crate::outcome_execution::{BudgetAdmission, OutcomeExecution};
use crate::outcome_result::OutcomeStatus;
use crate::outcome_result::{OutcomeBlock, OutcomeBlockReason, OutcomeNoop};
use crate::prepared_outcome::{ResolvedOrder, TableContext};
use crate::production_job::{LineConditionContext, start_line_in};
use crate::runtime_identity::RuntimeIdentity;

/// Query candidates are exact captured identities. Later mutation cannot add a successor.
pub fn resolve(
    snapshot: &CheckpointState,
    context: &TableContext<'_>,
    value: &Value,
    config: &GameConfig,
) -> Result<ResolvedOrder, EngineError> {
    let invalid = || EngineError::new(ErrorKind::InvalidRuntime, "Order definition is invalid.");
    let production_uid = value["productionUid"].as_str().ok_or_else(invalid)?;
    let target = &value["target"];
    let (self_item_id, item_uid, mut candidates) = match target["type"].as_str() {
        Some("self") => (
            Some(context.subject.id.clone()),
            context.subject.item_uid.as_str(),
            vec![context.subject.clone()],
        ),
        Some("query") => {
            let uid = target["itemUid"].as_str().ok_or_else(invalid)?;
            let distance: Distance =
                serde_json::from_value(target["distance"].clone()).map_err(|_| invalid())?;
            let candidates = snapshot
                .items
                .iter()
                .filter(|item| {
                    item.item_uid == uid && distance.matches(context.origin, &item.location)
                })
                .cloned()
                .collect();
            (None, uid, candidates)
        }
        _ => return Err(invalid()),
    };
    if config
        .items
        .get(item_uid)
        .and_then(|item| item.production.as_ref())
        .is_none_or(|production| {
            !production
                .lines
                .iter()
                .any(|line| line.uid == production_uid)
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
            u128::from(item.location.position.x.abs_diff(context.origin.position.x))
                + u128::from(item.location.position.y.abs_diff(context.origin.position.y))
        };
        distance(left)
            .cmp(&distance(right))
            .then_with(|| left.location.position.y.cmp(&right.location.position.y))
            .then_with(|| left.location.position.x.cmp(&right.location.position.x))
            .then_with(|| compare(&left.id, &right.id))
    });
    Ok(ResolvedOrder {
        self_item_id,
        production_uid: production_uid.to_owned(),
        candidates,
    })
}

/// Only ordinary busy/unavailable start refusal advances to another captured candidate.
pub fn apply(
    draft: &mut RuntimeDraft,
    outcome: &ResolvedOrder,
    condition_snapshot: &CheckpointState,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    execution: &OutcomeExecution,
) -> Result<OutcomeStatus, EngineError> {
    if outcome
        .self_item_id
        .as_ref()
        .is_some_and(|id| !draft.state.items.iter().any(|item| item.id == *id))
    {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: outcome
                .self_item_id
                .clone()
                .expect("Retired Self branch has an exact identity"),
        }));
    }
    match execution.admit() {
        BudgetAdmission::Exhausted => {
            return Ok(OutcomeStatus::Blocked(OutcomeBlock::new(
                OutcomeBlockReason::OrderUnavailable {
                    production_uid: outcome.production_uid.clone(),
                },
                "Order causal allowance is exhausted.",
            )));
        }
        BudgetAdmission::Admitted => (),
    }
    for candidate in &outcome.candidates {
        if !draft
            .state
            .items
            .iter()
            .any(|item| item.id == candidate.id && item.item_uid == candidate.item_uid)
        {
            continue;
        }
        let context = LineConditionContext {
            snapshot: condition_snapshot,
            subject: candidate,
            origin: &candidate.location,
        };
        match start_line_in(
            draft,
            &candidate.id,
            &outcome.production_uid,
            config,
            identity,
            Some(&context),
            execution,
        ) {
            Ok(_) => return Ok(OutcomeStatus::Applied),
            Err(error)
                if matches!(&error.kind, ErrorKind::Domain(domain) if matches!(domain.as_ref(),
                    DomainError::Blocked(OutcomeBlockReason::JobOwnerBusy { .. })
                    | DomainError::LineRunUnavailable { .. }
                )) => {}
            Err(error) => return Err(error),
        }
    }
    Ok(OutcomeStatus::Blocked(OutcomeBlock::new(
        OutcomeBlockReason::OrderUnavailable {
            production_uid: outcome.production_uid.clone(),
        },
        "No captured Production candidate can start.",
    )))
}
