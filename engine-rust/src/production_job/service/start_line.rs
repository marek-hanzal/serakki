use crate::condition::evaluate_condition;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, JobEvent};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::item_location::BoardLocation;
use crate::job::Job;
use crate::job_completion::attempt_completion_in;
use crate::line_inputs::{InputResolution, apply_inputs, resolve_inputs};
use crate::line_run_failure::LineRunFailure;
use crate::outcome_execution::OutcomeExecution;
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
    start_line_in(
        draft,
        owner_id,
        production_uid,
        config,
        identity,
        None,
        &OutcomeExecution::new(),
    )
}

pub struct LineConditionContext<'a> {
    pub snapshot: &'a CheckpointState,
    pub subject: &'a RuntimeItem,
    pub origin: &'a BoardLocation,
}

/// Nested Order keeps captured Condition facts while paying from the live candidate.
pub fn start_line_in(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    production_uid: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    conditions: Option<&LineConditionContext<'_>>,
    execution: &OutcomeExecution,
) -> Result<Job, EngineError> {
    let job = admit_paid_line(
        draft,
        owner_id,
        production_uid,
        config,
        identity,
        conditions,
    )?;
    if job.remaining_ms == 0 && draft.state.jobs.iter().any(|live| live.id == job.id) {
        // Expected output blocks retain paid ready work; other errors reject the whole parent.
        attempt_completion_in(draft, &job.id, config, identity, execution)?;
    }
    Ok(job)
}

/// Admission returns before synchronous completion: captured owner/input temporaries must
/// leave the native stack before a bounded nested Order can admit its next paid Job.
fn admit_paid_line(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    production_uid: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    conditions: Option<&LineConditionContext<'_>>,
) -> Result<Job, EngineError> {
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == owner_id)
        .cloned()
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
                &draft.state,
                context.origin,
            ),
        },
        None => Ok(true),
    };
    let available = evaluate_gate(line.available.as_deref())?;
    let run_while = evaluate_gate(line.run_while.as_deref())?;
    let plans = resolve_inputs(&draft.state, &owner, line, config)?;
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
    let job = Job {
        id: format!("job:{}", identity.issue()?),
        owner_item_id: owner_id.to_owned(),
        production_uid: production_uid.to_owned(),
        duration_ms: line.runtime_ms,
        remaining_ms: line.runtime_ms,
    };
    draft.state.jobs.push(job.clone());
    let first_payment_fact = draft.facts.len();
    apply_inputs(draft, &plans, config, identity)?;
    if draft.state.jobs.iter().any(|live| live.id == job.id) {
        draft.facts.insert(
            first_payment_fact,
            EngineFact::JobAdmitted(JobEvent {
                space: owner.location.space,
                job_id: job.id.clone(),
                owner_item_id: owner.id,
                item_uid: owner.item_uid,
                production_uid: production_uid.to_owned(),
            }),
        );
    }
    Ok(job)
}
