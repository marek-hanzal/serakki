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
    replace_live(draft, owner, item_uid, config, identity, None)
}

pub(crate) fn replace_single_pulse(
    draft: &mut RuntimeDraft,
    owner_index: usize,
    item_uid: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    let owner = draft.state.items[owner_index].clone();
    replace_live(draft, owner, item_uid, config, identity, Some(owner_index)).map(|_| ())
}

fn replace_live(
    draft: &mut RuntimeDraft,
    owner: RuntimeItem,
    item_uid: &str,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    leaf_slot: Option<usize>,
) -> Result<(OutcomeStatus, Option<Replacement>), EngineError> {
    owner.assert_available()?;
    let replacement =
        crate::create_runtime_item::create(item_uid, owner.location.clone(), config, identity)?;
    let replacement_id = replacement.id.clone();
    let status = if let Some(index) = leaf_slot {
        crate::force_remove::replace_leaf(draft, index, &owner, replacement, config)?
    } else {
        crate::force_remove::remove(draft, &owner.id, Some(replacement), config)?
    };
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
