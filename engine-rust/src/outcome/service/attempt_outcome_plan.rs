use crate::outcome_result::OutcomeBlock;
use serde_json::Value;

use crate::condition::evaluate_condition;
use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::outcome::apply_outcome_plan;
use crate::outcome_result::{OutcomeNoop, OutcomeStatus};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum AttemptStatus {
    Applied,
    Noop(OutcomeNoop),
    Unavailable { condition_uid: String },
    Blocked(OutcomeBlock),
}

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
) -> Result<AttemptStatus, EngineError> {
    if let Some(uid) = available
        && !evaluate_condition(config, &draft.state, owner, uid)?
    {
        return Ok(AttemptStatus::Unavailable {
            condition_uid: uid.to_owned(),
        });
    }
    let mut candidate = RuntimeDraft {
        state: draft.state.clone(),
        facts: Vec::new(),
    };
    let mut random = SeededRandom::new(seed);
    let accepted = match apply_outcome_plan(
        &mut candidate,
        &draft.state,
        owner,
        plan,
        config,
        identity,
        &mut random,
    )? {
        OutcomeStatus::Blocked(cause) => return Ok(AttemptStatus::Blocked(cause)),
        OutcomeStatus::Applied => AttemptStatus::Applied,
        OutcomeStatus::Noop(reason) => AttemptStatus::Noop(reason),
    };
    draft.state = candidate.state;
    draft.facts.extend(candidate.facts);
    Ok(accepted)
}
