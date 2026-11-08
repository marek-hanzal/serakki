use crate::command_reference::read_semantic;
use crate::condition::evaluate_condition;
use crate::default_line::read_default;
use crate::default_line_failure::DefaultLineFailure;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_runtime::RuntimeDraft;
use crate::item_reference::BoardItemReference;
use crate::job::Job;
use crate::production_job::start_line;
use crate::runtime_identity::RuntimeIdentity;

/// This is the inner Default-start mutation. The TS activation owner retains open/stale UI policy.
pub fn start(
    draft: &mut RuntimeDraft,
    reference: &BoardItemReference,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<Job, EngineError> {
    let owner = read_semantic(&draft.state, reference)?.clone();
    if reference.location.space != draft.state.current_space {
        return Err(EngineError::domain(
            DomainError::BoardItemReferenceConflict {
                item_id: reference.item_id.clone(),
            },
            "The Item is no longer in the active Space.",
        ));
    }
    let line = read_default(config, &draft.state, &owner)?;
    if let Some(condition_uid) = &line.visible
        && !evaluate_condition(config, &draft.state, &owner, condition_uid)?
    {
        return Err(EngineError::domain(
            DomainError::DefaultLineUnavailable {
                owner_item_id: owner.id,
                reason: DefaultLineFailure::Hidden {
                    production_uid: line.uid.clone(),
                    condition_uid: condition_uid.clone(),
                },
            },
            "The effective Default Production is hidden.",
        ));
    }
    start_line(draft, &owner.id, &line.uid, config, identity)
}
