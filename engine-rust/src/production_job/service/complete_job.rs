use std::rc::Rc;

use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent, JobEvent};
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::job::Job;
use crate::outcome::{execute_table, prepare_table};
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
    let job = draft
        .state
        .jobs
        .iter()
        .find(|job| job.id == job_id)
        .cloned()
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::JobNotFound {
                    job_id: job_id.to_owned(),
                },
                format!("Job {job_id} is missing."),
            )
        })?;
    attempt_live_completion(draft, job, config, identity)
}

/// The immediate caller pins the first live Job before mutable access. A frozen step-start
/// handle cannot prove this receipt; no mutation may intervene between lookup and settlement.
pub(crate) fn attempt_live_completion(
    draft: &mut RuntimeDraft,
    job: Job,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<CompletionStatus, EngineError> {
    if job.remaining_ms != 0 {
        return Err(EngineError::domain(
            DomainError::JobNotReady {
                job_id: job.id.clone(),
                remaining_ms: job.remaining_ms,
            },
            format!("Job {} still has work.", job.id),
        ));
    }
    let owner_index = draft
        .find_item_slot(&job.owner_item_id, None)
        .expect("A canonical paid Job must retain its exact live owner");
    let owner = &draft.state.items[owner_index];
    if let Err(error) = owner.assert_available() {
        return Ok(CompletionStatus::PaidReady {
            cause: error
                .into_outcome_block()
                .expect("Item hold is an expected block"),
        });
    }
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
    let mut candidate = draft.fork();
    Rc::make_mut(&mut candidate.state.jobs).retain(|candidate| candidate.id != job.id);
    // This completion stream deliberately excludes world time, retry count, session RNG and
    // Tick grouping. Identity entropy remains outside the candidate and is never recycled.
    let mut random = SeededRandom::new(&format!(
        "serakki:job-completion:v3:{}:{}:{}",
        job.id, job.owner_item_id, job.production_uid
    ));
    let plan = line
        .get("outcome")
        .expect("A canonical Production recipe has an explicit Outcome plan");
    let context = TableContext {
        definition_uid: &owner.item_uid,
        subject: owner,
        origin: &owner.location,
        placement_origin: &owner.location,
        context_runtime: &draft.state,
        interaction_target_id: None,
    };
    let output = prepare_table(&draft.state, &context, plan, config, &mut random)
        .and_then(|table| execute_table(&mut candidate, &table, config, identity, &mut random));
    match output {
        Ok(OutcomeStatus::Accepted) => (),
        Ok(OutcomeStatus::Blocked(cause)) => return Ok(CompletionStatus::PaidReady { cause }),
        Err(error) => match error.into_outcome_block() {
            Ok(cause) => return Ok(CompletionStatus::PaidReady { cause }),
            Err(error) => return Err(error),
        },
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
    draft.adopt(candidate);
    Ok(CompletionStatus::Completed)
}
