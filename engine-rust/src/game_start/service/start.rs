use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_runtime::RuntimeDraft;
use crate::resolve_space_instance::instance_id;
use crate::runtime_identity::RuntimeIdentity;
use crate::space_reset::reset;
use crate::start_spec::StartSpec;

/// Start uses the ordinary reset owner against one unpublished candidate. The caller owns
/// its transaction; later failure discards every room and fact without recycling identities.
pub fn start(
    draft: &mut RuntimeDraft,
    start: &StartSpec,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    if !draft.state.items.is_empty() || !draft.state.space_uid_by_instance.is_empty() {
        return Err(EngineError::domain(
            DomainError::RuntimeNotEmpty {
                item_count: draft.state.items.len(),
            },
            "The Game runtime is already initialized.",
        ));
    }
    draft.state.current_space = instance_id(&start.current_space_uid, None);
    for space_uid in &start.initial_space_uids {
        let facts = reset(
            draft,
            &instance_id(space_uid, None),
            space_uid,
            None,
            config,
            identity,
        )?;
        draft.facts.extend(facts);
    }
    Ok(())
}
