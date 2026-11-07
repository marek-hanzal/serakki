use crate::engine_error::{EngineError, ErrorCode};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent, JobEvent};
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::outcome::{OutcomeStatus, apply_outcome_plan};
use crate::runtime_identity::RuntimeIdentity;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CompletionStatus {
    Completed,
    Blocked,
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
        .ok_or_else(|| {
            EngineError::domain("JobNotFoundError", format!("Job {job_id} is missing."))
        })?;
    if job.remaining_ms != 0 {
        return Err(EngineError::domain(
            "JobNotReadyError",
            format!("Job {job_id} still has work."),
        ));
    }
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == job.owner_item_id)
        .ok_or_else(|| {
            EngineError::new(ErrorCode::InvalidRuntime, "Completion owner is missing.")
        })?;
    let line = config
        .items
        .get(&owner.item_uid)
        .and_then(|item| item.source["production"]["lines"].as_array())
        .and_then(|lines| {
            lines
                .iter()
                .find(|line| line["uid"].as_str() == Some(job.production_uid.as_str()))
        })
        .ok_or_else(|| {
            EngineError::new(ErrorCode::InvalidRuntime, "Completion recipe is missing.")
        })?;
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
        match apply_outcome_plan(
            &mut candidate,
            &draft.state,
            owner,
            plan,
            config,
            identity,
            &mut random,
        )? {
            OutcomeStatus::Applied { .. } => {}
            OutcomeStatus::Blocked => return Ok(CompletionStatus::Blocked),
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
