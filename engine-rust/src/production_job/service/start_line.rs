use crate::condition::evaluate_condition;
use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, JobEvent};
use crate::game_runtime::RuntimeDraft;
use crate::job::Job;
use crate::job_completion::attempt_completion;
use crate::line_inputs::{apply_inputs, resolve_inputs};
use crate::runtime_identity::RuntimeIdentity;

/// One immediate paid start inside its caller's unpublished transaction.
pub fn start_line(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    production_uid: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<Job, EngineError> {
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == owner_id)
        .cloned()
        .ok_or_else(|| EngineError::domain("ItemNotFoundError", "Production owner is missing."))?;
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
                "ProductionLineNotFoundError",
                "Production recipe is missing.",
            )
        })?;
    let available = match &line.available {
        Some(uid) => evaluate_condition(config, &draft.state, &owner, uid)?,
        None => true,
    };
    let plans = resolve_inputs(&draft.state, &owner, line, config)?;
    if draft
        .state
        .jobs
        .iter()
        .any(|job| job.owner_item_id == owner_id)
    {
        return Err(EngineError::domain(
            "JobOwnerBusyError",
            "Production owner already has paid work.",
        ));
    }
    if !available {
        return Err(EngineError::domain(
            "LineRunUnavailableError",
            "Production Available is false.",
        ));
    }
    if let Some(index) = plans.iter().position(Option::is_none) {
        return Err(EngineError::domain(
            "LineRunUnavailableError",
            format!("Production input {index} is unavailable."),
        ));
    }
    let plans: Vec<_> = plans
        .into_iter()
        .map(|plan| plan.expect("Complete input plan"))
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
        if job.remaining_ms == 0 {
            // Expected output blocks preserve the paid ready Job; every other error rejects
            // the caller's complete transaction, including the just-applied payment.
            attempt_completion(draft, &job.id, config, identity)?;
        }
    }
    Ok(job)
}
