use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_event::EngineFact;
use crate::game_runtime::RuntimeDraft;
use crate::outcome_result::{OutcomeNoop, OutcomeStatus};
use crate::runtime_identity::RuntimeIdentity;

/// Explicit Self removal records visible lifecycle separately from material cleanup.
pub fn remove_self(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    config: &GameConfig,
) -> Result<OutcomeStatus, EngineError> {
    let Some(owner) = draft
        .state
        .items
        .iter()
        .find(|item| item.id == owner_id)
        .cloned()
    else {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: owner_id.to_owned(),
        }));
    };
    let status = crate::force_remove::remove(draft, owner_id, None, config)?;
    if matches!(status, OutcomeStatus::Applied) {
        draft.facts.push(EngineFact::LifecycleSettled {
            item_id: owner.id.clone(),
            item_uid: owner.item_uid.clone(),
            location: owner.location.clone(),
            visible: true,
            replacement_item_ids: Vec::new(),
        });
    }
    Ok(status)
}

/// A successor is a fresh identity at the captured cell. Later Self leaves still refer to
/// the retired original ID and cannot mutate or remove this replacement implicitly.
pub fn replace_self(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    item_uid: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<OutcomeStatus, EngineError> {
    let Some(owner) = draft
        .state
        .items
        .iter()
        .find(|item| item.id == owner_id)
        .cloned()
    else {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: owner_id.to_owned(),
        }));
    };
    let replacement =
        crate::create_runtime_item::create(item_uid, owner.location.clone(), config, identity)?;
    let replacement_id = replacement.id.clone();
    let status = crate::force_remove::remove(draft, owner_id, Some(replacement), config)?;
    if matches!(status, OutcomeStatus::Applied) {
        draft.facts.push(EngineFact::LifecycleSettled {
            item_id: owner.id.clone(),
            item_uid: owner.item_uid.clone(),
            location: owner.location.clone(),
            visible: true,
            replacement_item_ids: vec![replacement_id],
        });
    }
    Ok(status)
}
