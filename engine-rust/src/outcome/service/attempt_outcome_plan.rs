use serde_json::Value;

use crate::condition::evaluate_condition;
use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::outcome::{apply_outcome_plan, try_apply_counter_pulse};
use crate::outcome_result::OutcomeStatus;
use crate::runtime_identity::RuntimeIdentity;

fn single_replace_uid(plan: &Value) -> Option<&str> {
    if plan["type"].as_str() != Some("sequence") || plan.get("available").is_some() {
        return None;
    }
    let [outcome] = plan["outcome"].as_array()?.as_slice() else {
        return None;
    };
    if outcome["type"].as_str() != Some("replace") || outcome.get("available").is_some() {
        return None;
    }
    outcome["itemUid"].as_str()
}

/// One direct action observes a pinned predecessor. A blocked tail discards every sibling
/// output, while its Interval caller retains the consumed pulse.
pub fn attempt(
    draft: &mut RuntimeDraft,
    owner_index: usize,
    plan: &Value,
    available: Option<&str>,
    seed: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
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
        && owner
            .inventories
            .as_ref()
            .is_none_or(|rooms| rooms.is_empty())
        // The schedule hint alone cannot prove the first occurrence of an aliased ID.
        && draft.find_item_slot(&owner.id, None) == Some(owner_index)
    {
        if draft
            .state
            .space_uid_by_instance
            .contains_key(&owner.location.space)
            && let Err(error) = crate::lifecycle_outcome::replace_single_pulse(
                draft,
                owner_index,
                item_uid,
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
    let mut random = SeededRandom::new(seed);
    match apply_outcome_plan(
        &mut candidate,
        &draft.state,
        &owner,
        plan,
        config,
        identity,
        &mut random,
    )? {
        OutcomeStatus::Blocked(_) => return Ok(()),
        OutcomeStatus::Accepted => (),
    }
    draft.adopt(candidate);
    Ok(())
}
