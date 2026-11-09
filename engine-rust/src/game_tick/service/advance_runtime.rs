use std::collections::HashSet;
use std::rc::Rc;

use crate::condition::evaluate_condition;
use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_runtime::{ItemPopulation, RuntimeDraft};
use crate::identity_order::compare;
use crate::job::Job;
use crate::job_completion::attempt_live_completion;
use crate::runtime_identity::RuntimeIdentity;

const STEP_MS: u64 = 100;
const BACKGROUND_SLOTS: u64 = 50;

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

fn sorted_jobs(
    state: &CheckpointState,
    population: &ItemPopulation,
    spaces: &HashSet<String>,
) -> Vec<Job> {
    let mut jobs = Vec::new();
    for job in state.jobs.iter() {
        let owner_index = population
            .find_slot(&state.items, &job.owner_item_id, None)
            .expect("A canonical paid Job must retain its exact live owner");
        let owner = &state.items[owner_index];
        if spaces.contains(&owner.location.space) {
            jobs.push(job.clone());
        }
    }
    jobs.sort_by(|first, second| compare(&first.id, &second.id));
    jobs
}

fn runnable_jobs(
    state: &CheckpointState,
    jobs: &[Job],
    population: &ItemPopulation,
    config: &GameConfig,
) -> Result<HashSet<String>, EngineError> {
    let mut runnable = HashSet::new();
    for job in jobs {
        let owner_index = population
            .find_slot(&state.items, &job.owner_item_id, None)
            .expect("Frozen Job owner was admitted before any mutation");
        let owner = &state.items[owner_index];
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
            .expect("A canonical paid Job must retain its authored Production recipe");
        let runnable_now = match &line.run_while {
            Some(uid) => evaluate_condition(config, state, owner, uid)?,
            None => true,
        };
        if runnable_now {
            runnable.insert(job.id.clone());
        } else {
            runnable.remove(&job.id);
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
            ErrorKind::InvalidMessage,
            "Tick budget must contain whole 100 ms steps.",
        ));
    }
    for _ in 0..elapsed_ms / STEP_MS {
        let step_start = draft.state.clone();
        let cursor = draft.state.space_simulation_cursor.unwrap_or(0) % BACKGROUND_SLOTS;
        let spaces = simulation_spaces(&draft.state, cursor);
        let previous_space = draft.state.current_space.clone();
        draft.state.time = draft.state.time.advance_step();
        let (jobs, runnable) = if draft.state.jobs.is_empty() {
            (Vec::new(), HashSet::new())
        } else {
            let population = draft.item_population();
            let jobs = sorted_jobs(&draft.state, &population, &spaces);
            let runnable = runnable_jobs(&draft.state, &jobs, &population, config)?;
            // Only immutable ordinals are shared. Every value borrow ends before credit,
            // and completion still re-reads its exact live owner after earlier outputs.
            (jobs, runnable)
        };

        // Every decision uses the post-clock workStart, before any completion can mutate it.
        for index in 0..draft.state.jobs.len() {
            let job = &draft.state.jobs[index];
            if runnable.contains(&job.id) && job.remaining_ms != 0 {
                let remaining_ms = job.remaining_ms.saturating_sub(STEP_MS);
                // Paused and already-ready work keeps the whole immutable population shared.
                Rc::make_mut(&mut draft.state.jobs)[index].remaining_ms = remaining_ms;
            }
        }
        for job in jobs {
            // Only the common step credit can make captured work ready. Earlier outputs may
            // retire that work, so eligibility still requires the exact live ready identity.
            if !runnable.contains(&job.id) || job.remaining_ms > STEP_MS {
                continue;
            }
            let Some(live_job) = draft.state.jobs.iter().find(|live| live.id == job.id) else {
                continue;
            };
            if live_job.remaining_ms != 0 {
                continue;
            }
            let live_job = live_job.clone();
            // Completion owns its atomic output attempt; a blocked Job stays paid and ready.
            let _ = attempt_live_completion(draft, live_job, config, identity)?;
        }
        crate::item_schedule::advance(draft, &step_start, &spaces, config, identity)?;
        crate::atmosphere::advance(&mut draft.state, &spaces)?;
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
