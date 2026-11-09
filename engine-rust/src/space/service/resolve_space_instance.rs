use std::rc::Rc;

use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_event::EngineFact;
use crate::game_runtime::RuntimeDraft;
use crate::outcome_result::OutcomeBlockReason;
use crate::runtime_identity::RuntimeIdentity;
use crate::space_reset::reset;

pub struct ResolvedSpace {
    pub space: String,
    pub facts: Vec<EngineFact>,
}

pub enum SpaceResolution {
    Resolved(ResolvedSpace),
    OwnerRetired { owner_item_id: String },
}

/// Creating definition and exact owner address a stable room; active definition may change.
pub fn instance_id(space_uid: &str, owner_id: Option<&str>) -> String {
    match owner_id {
        None => serde_json::to_string(&["global", space_uid]),
        Some(owner_id) => serde_json::to_string(&["inventory", owner_id, space_uid]),
    }
    .expect("Space identity strings serialize")
}

/// Initialize only on first admitted use. A dead owner returns no destination, while a
/// missing definition rejects before owner lookup. Navigation remains with the caller.
pub fn resolve(
    draft: &mut RuntimeDraft,
    space_uid: &str,
    owner_id: Option<&str>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<SpaceResolution, EngineError> {
    if (owner_id.is_some() && space_uid == "__proto__") || !config.spaces.contains_key(space_uid) {
        return Err(EngineError::blocked(
            OutcomeBlockReason::SpaceNotFound {
                space: None,
                space_uid: Some(space_uid.to_owned()),
            },
            format!("Space definition {space_uid} is missing."),
        ));
    }
    let owner = owner_id
        .and_then(|id| draft.state.items.iter().find(|item| item.id == id))
        .cloned();
    if let Some(owner_id) = owner_id
        && owner.is_none()
    {
        return Ok(SpaceResolution::OwnerRetired {
            owner_item_id: owner_id.to_owned(),
        });
    }
    let space = instance_id(space_uid, owner_id);
    if draft.state.space_uid_by_instance.contains_key(&space) {
        return Ok(SpaceResolution::Resolved(ResolvedSpace {
            space,
            facts: Vec::new(),
        }));
    }
    if let Some(owner) = &owner {
        owner.assert_available()?;
    }
    let facts = reset(draft, &space, space_uid, owner_id, config, identity)?;
    if let Some(mut owner) = owner {
        owner
            .inventories
            .get_or_insert_default()
            .insert(space_uid.to_owned(), space.clone());
        owner.revision = format!("revision:{}", identity.issue()?);
        if let Some(index) = draft
            .state
            .items
            .iter()
            .position(|item| item.id == owner.id)
        {
            Rc::make_mut(&mut draft.state.items)[index] = owner;
        }
    }
    Ok(SpaceResolution::Resolved(ResolvedSpace { space, facts }))
}
