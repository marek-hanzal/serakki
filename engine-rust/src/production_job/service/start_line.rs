use std::rc::Rc;

use crate::condition::evaluate_condition;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, JobEvent};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::item_location::BoardLocation;
use crate::job::{Job, JobFields};
use crate::line_inputs::{InputResolution, apply_inputs, resolve_inputs};
use crate::line_run_failure::LineRunFailure;
use crate::outcome_result::OutcomeBlockReason;
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

/// One immediate paid start inside its caller's unpublished transaction.
pub fn start_line(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    production_uid: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<Job, EngineError> {
    start_line_in(draft, owner_id, production_uid, config, identity, None)
}

pub struct LineConditionContext<'a> {
    pub snapshot: &'a CheckpointState,
    pub subject: &'a RuntimeItem,
    pub origin: &'a BoardLocation,
    pub context_runtime: &'a CheckpointState,
}

/// Nested Order keeps captured Condition facts while paying from the live candidate.
pub fn start_line_in(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    production_uid: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    conditions: Option<&LineConditionContext<'_>>,
) -> Result<Job, EngineError> {
    let owner = draft
        .find_item_slot(owner_id, None)
        .map(|index| draft.state.items[index].clone())
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(owner_id.to_owned()),
                    item_uid: None,
                },
                "Production owner is missing.",
            )
        })?;
    let line = config
        .items
        .get(&owner.item_uid)
        .and_then(|item| item.production.as_ref())
        .and_then(|production| {
            production
                .lines
                .iter()
                .find(|line| line.uid == production_uid)
        })
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ProductionLineNotFound {
                    item_id: owner.id.clone(),
                    production_uid: production_uid.to_owned(),
                },
                "Production recipe is missing.",
            )
        })?;
    let evaluate_gate = |condition_uid: Option<&str>| match condition_uid {
        Some(uid) => match conditions {
            None => evaluate_condition(config, &draft.state, &owner, uid),
            Some(context) => crate::condition::evaluate_condition_context(
                config,
                context.snapshot,
                &owner.item_uid,
                context.subject,
                uid,
                context.context_runtime,
                context.origin,
            ),
        },
        None => Ok(true),
    };
    let available = evaluate_gate(line.available.as_deref())?;
    let run_while = evaluate_gate(line.run_while.as_deref())?;
    let plans = resolve_inputs(&draft.state, &owner, line, config)?;
    owner.assert_available()?;
    if draft
        .state
        .jobs
        .iter()
        .any(|job| job.owner_item_id == owner_id)
    {
        return Err(EngineError::blocked(
            OutcomeBlockReason::JobOwnerBusy {
                owner_item_id: owner_id.to_owned(),
                job_ids: draft
                    .state
                    .jobs
                    .iter()
                    .filter(|job| job.owner_item_id == owner_id)
                    .map(|job| job.id.clone())
                    .collect(),
            },
            "Production owner already has paid work.",
        ));
    }
    if !available {
        return Err(EngineError::domain(
            DomainError::LineRunUnavailable {
                owner_item_id: owner_id.to_owned(),
                production_uid: production_uid.to_owned(),
                reason: LineRunFailure::Disabled,
            },
            "Production Available is false.",
        ));
    }
    if !run_while {
        return Err(EngineError::domain(
            DomainError::LineRunUnavailable {
                owner_item_id: owner_id.to_owned(),
                production_uid: production_uid.to_owned(),
                reason: LineRunFailure::RunWhileDisabled,
            },
            "Production Run while is false.",
        ));
    }
    if let Some(index) = plans.iter().find_map(|plan| match plan {
        InputResolution::Payable(_) => None,
        InputResolution::Unavailable { input_index } => Some(*input_index),
    }) {
        return Err(EngineError::domain(
            DomainError::LineRunUnavailable {
                owner_item_id: owner_id.to_owned(),
                production_uid: production_uid.to_owned(),
                reason: LineRunFailure::InputUnavailable { input_index: index },
            },
            format!("Production input {index} is unavailable."),
        ));
    }
    let plans: Vec<_> = plans
        .into_iter()
        .map(|plan| match plan {
            InputResolution::Payable(plan) => plan,
            InputResolution::Unavailable { .. } => {
                unreachable!("Complete input admission precedes payment")
            }
        })
        .collect();
    let job = Job::from(JobFields {
        id: format!("job:{}", identity.issue()?),
        owner_item_id: owner_id.to_owned(),
        production_uid: production_uid.to_owned(),
        duration_ms: line.runtime_ms,
        remaining_ms: line.runtime_ms,
    });
    Rc::make_mut(&mut draft.state.jobs).push(job.clone());
    let first_payment_fact = draft.facts.len();
    apply_inputs(draft, &plans, config)?;
    if draft.state.jobs.iter().any(|live| live.id == job.id) {
        draft.facts.insert(
            first_payment_fact,
            EngineFact::JobAdmitted(JobEvent {
                space: owner.location.space.clone(),
                job_id: job.id.clone(),
                owner_item_id: owner.id.clone(),
                item_uid: owner.item_uid.clone(),
                production_uid: production_uid.to_owned(),
            }),
        );
    }
    Ok(job)
}
