use serde_json::Value;

use crate::condition::evaluate_condition;
use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::outcome::apply_outcome_plan;
use crate::outcome_result::OutcomeStatus;
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

/// One direct action observes a pinned predecessor. A blocked tail discards every sibling
/// output, while its caller keeps ownership of the consumed pulse or waiting activation.
pub fn attempt(
    draft: &mut RuntimeDraft,
    owner: &RuntimeItem,
    plan: &Value,
    available: Option<&str>,
    seed: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    if !owner.is_available() {
        return Ok(());
    }
    if let Some(uid) = available
        && !evaluate_condition(config, &draft.state, owner, uid)?
    {
        return Ok(());
    }
    let mut candidate = RuntimeDraft {
        state: draft.state.clone(),
        facts: Vec::new(),
    };
    let mut random = SeededRandom::new(seed);
    match apply_outcome_plan(
        &mut candidate,
        &draft.state,
        owner,
        plan,
        config,
        identity,
        &mut random,
    )? {
        OutcomeStatus::Blocked(_) => return Ok(()),
        OutcomeStatus::Accepted => (),
    }
    draft.state = candidate.state;
    draft.facts.extend(candidate.facts);
    Ok(())
}
