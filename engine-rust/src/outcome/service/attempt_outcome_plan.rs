use crate::condition::evaluate_condition;
use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_random::WorldRandom;
use crate::game_runtime::RuntimeDraft;
use crate::outcome::{apply_outcome_plan, try_apply_counter_pulse};
use crate::outcome_program::{Outcome, OutcomeEntry, OutputTable};
use crate::outcome_result::OutcomeStatus;
use crate::runtime_identity::RuntimeIdAllocator;

fn single_replace_uid(plan: &OutputTable) -> Option<u32> {
    let OutputTable::Sequence { outcome } = plan else {
        return None;
    };
    let [
        OutcomeEntry {
            available: None,
            outcome: Outcome::Replace { item_uid },
        },
    ] = outcome.as_slice()
    else {
        return None;
    };
    Some(*item_uid)
}

/// World savepoints discard blocked effects while borrowing the one outer RNG.
/// An Interval retains its already-consumed phase regardless of expected refusal.
pub fn attempt(
    draft: &mut RuntimeDraft,
    owner_index: usize,
    plan: &OutputTable,
    available: Option<&u32>,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator<'_>,
    random: &mut WorldRandom,
) -> Result<(), EngineError> {
    if !draft.state.items[owner_index].is_available() {
        return Ok(());
    }
    if let Some(uid) = available
        && !evaluate_condition(config, &draft.state, &draft.state.items[owner_index], uid)?
    {
        return Ok(());
    }
    if try_apply_counter_pulse(draft, owner_index, plan, config, identity)? {
        return Ok(());
    }
    let owner = &draft.state.items[owner_index];
    if available.is_none()
        && let Some(item_uid) = single_replace_uid(plan)
        && !draft
            .state
            .spaces
            .iter()
            .any(|row| row.owner_id == owner.id)
        && draft.find_item_slot(&owner.id, None) == Some(owner_index)
    {
        if draft.state.contains_space(&owner.location.space)
            && let Err(error) = crate::lifecycle_outcome::replace_single_pulse(
                draft,
                owner_index,
                &item_uid,
                config,
                identity,
            )
        {
            error.into_outcome_block()?;
        }
        return Ok(());
    }
    let owner = owner.clone();
    let mut candidate = draft.fork();
    match apply_outcome_plan(
        &mut candidate,
        &draft.state,
        &owner,
        plan,
        config,
        identity,
        random,
    )? {
        OutcomeStatus::Blocked(_) => return Ok(()),
        OutcomeStatus::Accepted => (),
    }
    draft.adopt(candidate);
    Ok(())
}
