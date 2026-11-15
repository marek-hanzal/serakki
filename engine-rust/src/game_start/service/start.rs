use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_runtime::RuntimeDraft;
use crate::runtime_identity::RuntimeIdAllocator;
use crate::start_spec::StartSpec;

/// Authored array order is identity order: Space row first, then every board
/// occupant's Item ID and revision, before initializing the following Space.
pub fn start(
    draft: &mut RuntimeDraft,
    start: &StartSpec,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator<'_>,
) -> Result<(), EngineError> {
    if !draft.state.items.is_empty() || !draft.state.spaces.is_empty() {
        return Err(EngineError::domain(
            DomainError::RuntimeNotEmpty {
                item_count: draft.state.items.len(),
            },
            "The Game runtime is already initialized.",
        ));
    }
    for uid in &start.initial_space_uids {
        let initialized =
            crate::resolve_space_instance::initialize(draft, uid, uid, None, config, identity)?;
        draft.facts.extend(initialized.facts);
    }
    draft.state.current_space = draft
        .state
        .find_space(0, start.current_space_uid)
        .map_or(0, |row| row.id);
    Ok(())
}
