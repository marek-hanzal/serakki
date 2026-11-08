use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent, JobEvent};
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::outcome::{execute_table, prepare_table};
use crate::outcome_execution::OutcomeExecution;
use crate::outcome_result::OutcomeBlock;
use crate::outcome_result::OutcomeStatus;
use crate::prepared_outcome::TableContext;
use crate::runtime_identity::RuntimeIdentity;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CompletionStatus {
    Completed,
    PaidReady { cause: OutcomeBlock },
}

/// Complete already-paid work against one pinned snapshot. Only a successful output candidate
/// replaces the caller's draft; expected placement blocks retain the exact ready Job and facts.
pub fn attempt_completion(
    draft: &mut RuntimeDraft,
    job_id: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<CompletionStatus, EngineError> {
    attempt_completion_in(draft, job_id, config, identity, &OutcomeExecution::new())
}

/// Nested immediate work inherits the outer causal allowance without inheriting its RNG.
pub fn attempt_completion_in(
    draft: &mut RuntimeDraft,
    job_id: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    execution: &OutcomeExecution,
) -> Result<CompletionStatus, EngineError> {
    let job = draft
        .state
        .jobs
        .iter()
        .find(|job| job.id == job_id)
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::JobNotFound {
                    job_id: job_id.to_owned(),
                },
                format!("Job {job_id} is missing."),
            )
        })?;
    if job.remaining_ms != 0 {
        return Err(EngineError::domain(
            DomainError::JobNotReady {
                job_id: job_id.to_owned(),
                remaining_ms: job.remaining_ms,
            },
            format!("Job {job_id} still has work."),
        ));
    }
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == job.owner_item_id)
        .expect("A canonical paid Job must retain its exact live owner");
    let line = config
        .items
        .get(&owner.item_uid)
        .and_then(|item| item.source["production"]["lines"].as_array())
        .and_then(|lines| {
            lines
                .iter()
                .find(|line| line["uid"].as_str() == Some(job.production_uid.as_str()))
        })
        .expect("A canonical paid Job must retain its authored Production recipe");
    let mut candidate = RuntimeDraft {
        state: draft.state.clone(),
        facts: Vec::new(),
    };
    candidate
        .state
        .jobs
        .retain(|candidate| candidate.id != job_id);
    // This completion stream deliberately excludes world time, retry count, session RNG and
    // Tick grouping. Identity entropy remains outside the candidate and is never recycled.
    let mut random = SeededRandom::new(&format!(
        "serakki:job-completion:v3:{}:{}:{}",
        job.id, job.owner_item_id, job.production_uid
    ));
    if let Some(plan) = line.get("outcome") {
        let context = TableContext {
            definition_uid: &owner.item_uid,
            subject: owner,
            origin: &owner.location,
            placement_origin: &owner.location,
            context_runtime: &draft.state,
            interaction_target_id: None,
        };
        let output =
            prepare_table(&draft.state, &context, plan, config, &mut random).and_then(|table| {
                execute_table(
                    &mut candidate,
                    &table,
                    config,
                    identity,
                    &mut random,
                    execution,
                )
            });
        match output {
            Ok(OutcomeStatus::Applied | OutcomeStatus::Noop(_)) => (),
            Ok(OutcomeStatus::Blocked(cause)) => return Ok(CompletionStatus::PaidReady { cause }),
            Err(error) => match error.into_outcome_block() {
                Ok(cause) => return Ok(CompletionStatus::PaidReady { cause }),
                Err(error) => return Err(error),
            },
        }
    }

    candidate.facts.insert(
        0,
        EngineFact::Event(GameEvent::JobCompleted(JobEvent {
            space: owner.location.space.clone(),
            job_id: job.id.clone(),
            owner_item_id: owner.id.clone(),
            item_uid: owner.item_uid.clone(),
            production_uid: job.production_uid.clone(),
        })),
    );
    draft.state = candidate.state;
    draft.facts.extend(candidate.facts);
    Ok(CompletionStatus::Completed)
}
