use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_event::EngineFact;
use crate::game_runtime::RuntimeDraft;
use crate::outcome_result::OutcomeBlockReason;
use crate::runtime_identity::RuntimeIdAllocator;
use crate::space_instance::SpaceInstance;
use std::rc::Rc;

pub struct ResolvedSpace {
    pub space: u64,
    pub facts: Vec<EngineFact>,
}
pub enum SpaceResolution {
    Resolved(ResolvedSpace),
    OwnerRetired { owner_item_id: u64 },
}

/// A single ownership row is published before any occupant is created. Runtime
/// identity allocation remains outside the caller's world/RNG rollback.
pub(crate) fn initialize(
    draft: &mut RuntimeDraft,
    creating_def: &u32,
    active_def: &u32,
    owner_id: Option<&u64>,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator<'_>,
) -> Result<ResolvedSpace, EngineError> {
    for uid in [creating_def, active_def] {
        if !config.spaces.contains_key(uid) {
            return Err(EngineError::blocked(
                OutcomeBlockReason::SpaceNotFound {
                    space: None,
                    space_uid: Some(*uid),
                },
                "Space definition is missing.",
            ));
        }
    }
    let space = identity.issue()?;
    Rc::make_mut(&mut draft.state.spaces).push(SpaceInstance {
        id: space,
        owner_id: owner_id.copied().unwrap_or(0),
        creating_def: *creating_def,
        active_def: *active_def,
    });
    let facts = crate::space_reset::reset(draft, &space, active_def, config, identity)?;
    if let Some(owner_id) = owner_id {
        let revision = identity.issue()?;
        if let Some(index) = draft.find_item_slot(owner_id, None) {
            Rc::make_mut(&mut draft.state.items)[index].revision = revision;
        }
    }
    Ok(ResolvedSpace { space, facts })
}

/// Definition admission precedes owner lookup. An existing pair issues no IDs;
/// a missing owned room admits availability before its row/contents are created.
pub fn resolve(
    draft: &mut RuntimeDraft,
    space_uid: &u32,
    owner_id: Option<&u64>,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator<'_>,
) -> Result<SpaceResolution, EngineError> {
    if !config.spaces.contains_key(space_uid) {
        return Err(EngineError::blocked(
            OutcomeBlockReason::SpaceNotFound {
                space: None,
                space_uid: Some(*space_uid),
            },
            "Space definition is missing.",
        ));
    }
    let owner = owner_id.and_then(|id| draft.state.items.iter().find(|item| item.id == *id));
    if let Some(id) = owner_id
        && owner.is_none()
    {
        return Ok(SpaceResolution::OwnerRetired { owner_item_id: *id });
    }
    if let Some(existing) = draft
        .state
        .find_space(owner_id.copied().unwrap_or(0), *space_uid)
    {
        return Ok(SpaceResolution::Resolved(ResolvedSpace {
            space: existing.id,
            facts: Vec::new(),
        }));
    }
    if let Some(owner) = owner {
        owner.assert_available()?;
    }
    initialize(draft, space_uid, space_uid, owner_id, config, identity)
        .map(SpaceResolution::Resolved)
}
