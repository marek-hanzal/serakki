use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_event::EngineFact;
use crate::game_runtime::RuntimeDraft;
use crate::outcome_result::OutcomeStatus;
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

/// A successful Replace receipt belongs only to its caller's exact Outcome table.
pub struct Replacement {
    pub source: RuntimeItem,
    pub successor_id: String,
}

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
        return Ok(OutcomeStatus::Accepted);
    };
    let status = crate::force_remove::remove(draft, owner_id, None, config)?;
    if matches!(status, OutcomeStatus::Accepted) {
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
) -> Result<(OutcomeStatus, Option<Replacement>), EngineError> {
    let Some(owner) = draft
        .state
        .items
        .iter()
        .find(|item| item.id == owner_id)
        .cloned()
    else {
        return Ok((OutcomeStatus::Accepted, None));
    };
    owner.assert_available()?;
    let replacement =
        crate::create_runtime_item::create(item_uid, owner.location.clone(), config, identity)?;
    let replacement_id = replacement.id.clone();
    let status = crate::force_remove::remove(draft, owner_id, Some(replacement), config)?;
    if matches!(status, OutcomeStatus::Accepted) {
        draft.facts.push(EngineFact::LifecycleSettled {
            item_id: owner.id.clone(),
            item_uid: owner.item_uid.clone(),
            location: owner.location.clone(),
            visible: true,
            replacement_item_ids: vec![replacement_id.clone()],
        });
        return Ok((
            status,
            Some(Replacement {
                source: owner,
                successor_id: replacement_id,
            }),
        ));
    }
    Ok((status, None))
}
