use crate::action_line_failure::ActionLineFailure;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::production::ProductionLine;
use crate::runtime_item::RuntimeItem;

/// Action executes its sole authored recipe; it owns no selection or runtime preference.
pub fn read_action<'a>(
    config: &'a GameConfig,
    owner: &RuntimeItem,
) -> Result<&'a ProductionLine, EngineError> {
    let definition = config.items.get(&owner.item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: Some(owner.id.clone()),
                item_uid: Some(owner.item_uid.clone()),
            },
            "Production owner definition is missing.",
        )
    })?;
    let reason = match definition
        .production
        .as_ref()
        .map(|production| production.lines.as_slice())
    {
        Some([line]) => return Ok(line),
        Some([]) | None => ActionLineFailure::NoProduction,
        Some(_) => ActionLineFailure::AmbiguousProduction,
    };
    Err(EngineError::domain(
        DomainError::ActionLineUnavailable {
            owner_item_id: owner.id.clone(),
            reason,
        },
        "Action requires exactly one Production recipe.",
    ))
}
