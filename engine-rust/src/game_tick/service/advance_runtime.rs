use std::collections::HashSet;

use crate::condition::evaluate_condition;
use crate::engine_error::{EngineError, ErrorCode};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::job::Job;
use crate::job_completion::attempt_completion;
use crate::runtime_identity::RuntimeIdentity;

const STEP_MS: u64 = 100;
const BACKGROUND_SLOTS: u64 = 50;

fn unsupported(message: impl Into<String>) -> EngineError {
    EngineError::new(ErrorCode::UnsupportedOperation, message)
}

fn simulation_spaces(state: &CheckpointState, cursor: u64) -> HashSet<String> {
    let mut spaces = HashSet::from([state.current_space.clone()]);
    for instance in state.space_uid_by_instance.keys() {
        // JS charCodeAt hashes UTF-16 code units, including both halves of a surrogate pair.
        let hash = instance
            .encode_utf16()
            .fold(2_166_136_261_u32, |hash, unit| {
                (hash ^ u32::from(unit)).wrapping_mul(16_777_619)
            });
        if u64::from(hash) % BACKGROUND_SLOTS == cursor {
            spaces.insert(instance.clone());
        }
    }
    spaces
}

fn admit_local_phases(
    state: &CheckpointState,
    spaces: &HashSet<String>,
    config: &GameConfig,
) -> Result<(), EngineError> {
    for item in &state.items {
        if !spaces.contains(&item.location.space) {
            continue;
        }
        let definition = config.items.get(&item.item_uid).ok_or_else(|| {
            EngineError::domain("ItemNotFoundError", "Tick Item definition is missing.")
        })?;
        for phase in ["interval", "reactions"] {
            if definition.source[phase]
                .as_array()
                .is_some_and(|entries| !entries.is_empty())
            {
                return Err(unsupported(format!(
                    "Tick {phase} for Item {} is not ported.",
                    item.id
                )));
            }
        }
    }
    if let Some(atmospheres) = &state.atmosphere_by_space {
        for (space, state) in atmospheres {
            if spaces.contains(space) && state.get("transition").is_some() {
                return Err(unsupported(
                    "Tick Atmosphere transition progress is not ported.",
                ));
            }
        }
    }
    Ok(())
}

fn sorted_jobs(state: &CheckpointState, spaces: &HashSet<String>) -> Result<Vec<Job>, EngineError> {
    let mut jobs = Vec::new();
    for job in &state.jobs {
        let owner = state
            .items
            .iter()
            .find(|item| item.id == job.owner_item_id)
            .ok_or_else(|| {
                EngineError::domain("ItemNotFoundError", "Tick Job owner is missing.")
            })?;
        if spaces.contains(&owner.location.space) {
            jobs.push(job.clone());
        }
    }
    jobs.sort_by(|first, second| first.id.cmp(&second.id));
    if jobs.len() < 2 {
        return Ok(jobs);
    }
    // TS uses localeCompare. Ordinary lowercase identity entropy has the same order;
    // other collation decisions require an explicit port rather than byte-order parity.
    if jobs.iter().any(|job| {
        !job.id.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b':' || byte == b'-'
        })
    }) || jobs.windows(2).any(|pair| {
        pair[0]
            .id
            .bytes()
            .zip(pair[1].id.bytes())
            .find(|(first, second)| first != second)
            .is_some_and(|(first, second)| {
                !first.is_ascii_alphanumeric() || !second.is_ascii_alphanumeric()
            })
    }) {
        return Err(unsupported(
            "Tick Job ID locale collation is not ported for this cohort.",
        ));
    }
    Ok(jobs)
}

fn runnable_jobs(
    state: &CheckpointState,
    jobs: &[Job],
    config: &GameConfig,
) -> Result<HashSet<String>, EngineError> {
    let mut runnable = HashSet::new();
    for job in jobs {
        let owner = state
            .items
            .iter()
            .find(|item| item.id == job.owner_item_id)
            .expect("Frozen Job owner was admitted before any mutation");
        let line = config
            .items
            .get(&owner.item_uid)
            .and_then(|definition| definition.production.as_ref())
            .and_then(|production| {
                production
                    .lines
                    .iter()
                    .find(|line| line.uid == job.production_uid)
            })
            .ok_or_else(|| {
                EngineError::domain("ProductionLineNotFoundError", "Tick Job recipe is missing.")
            })?;
        let available = match &line.available {
            Some(uid) => evaluate_condition(config, state, owner, uid)?,
            None => true,
        };
        if available {
            runnable.insert(job.id.clone());
        }
    }
    Ok(runnable)
}

/// Replays one whole fixed-step budget in the caller's unpublished transaction.
/// The caller must propagate failure and publish with per-step navigation already settled.
pub fn replay(
    draft: &mut RuntimeDraft,
    elapsed_ms: u64,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    if !elapsed_ms.is_multiple_of(STEP_MS) {
        return Err(EngineError::new(
            ErrorCode::InvalidMessage,
            "Tick budget must contain whole 100 ms steps.",
        ));
    }
    for _ in 0..elapsed_ms / STEP_MS {
        let cursor = draft.state.space_simulation_cursor.unwrap_or(0) % BACKGROUND_SLOTS;
        let spaces = simulation_spaces(&draft.state, cursor);
        admit_local_phases(&draft.state, &spaces, config)?;
        let previous_space = draft.state.current_space.clone();
        draft.state.time = draft.state.time.advance_step();
        let jobs = sorted_jobs(&draft.state, &spaces)?;
        let runnable = runnable_jobs(&draft.state, &jobs, config)?;

        // Every decision uses the post-clock workStart, before any completion can mutate it.
        for job in &mut draft.state.jobs {
            if runnable.contains(&job.id) {
                job.remaining_ms = job.remaining_ms.saturating_sub(STEP_MS);
            }
        }
        for job in jobs {
            if runnable.contains(&job.id)
                && draft
                    .state
                    .jobs
                    .iter()
                    .any(|live| live.id == job.id && live.remaining_ms == 0)
            {
                // Completion owns its atomic output attempt; a blocked Job stays paid and ready.
                let _ = attempt_completion(draft, &job.id, config, identity)?;
            }
        }
        // Outputs may introduce work in the later phases of this same fixed step.
        admit_local_phases(&draft.state, &spaces, config)?;
        if draft.state.current_space != previous_space
            && draft
                .state
                .space_uid_by_instance
                .contains_key(&previous_space)
        {
            draft.state.previous_space = Some(previous_space);
        }
        draft.state.space_simulation_cursor = Some((cursor + 1) % BACKGROUND_SLOTS);
    }
    Ok(())
}
