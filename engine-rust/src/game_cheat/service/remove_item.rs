use crate::cheat_item_failure::CheatCommand;
use crate::command_reference::{read_exact, read_semantic};
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_runtime::RuntimeDraft;
use crate::item_reference::ItemCommandReference;
use crate::runtime_item::RuntimeItem;

/// Player cheat removal is idle-only; root work is not silently forced or refunded.
pub fn remove(
    draft: &mut RuntimeDraft,
    reference: &ItemCommandReference,
    config: &GameConfig,
    cheats_enabled: bool,
) -> Result<RuntimeItem, EngineError> {
    if !cheats_enabled {
        return Err(EngineError::domain(
            DomainError::CheatModeDisabled {
                command: CheatCommand::RemoveItem,
            },
            "Cheats are disabled.",
        ));
    }
    let owner = match reference {
        ItemCommandReference::Semantic(reference) => {
            let owner = read_semantic(&draft.state, reference)?;
            if reference.location.space != draft.state.current_space {
                return Err(EngineError::domain(
                    DomainError::BoardItemReferenceConflict {
                        item_id: reference.item_id.clone(),
                    },
                    "The Item is no longer in the active Space.",
                ));
            }
            owner
        }
        ItemCommandReference::Exact(reference) => read_exact(&draft.state, reference)?,
    }
    .clone();
    let facts = crate::space::remove_item(&mut draft.state, &owner.id, config)?;
    draft
        .facts
        .push(EngineFact::Event(GameEvent::ItemDisappeared {
            space: owner.location.space.clone(),
            item_id: owner.id.clone(),
            item_uid: owner.item_uid.clone(),
            location: owner.location.clone(),
        }));
    draft.facts.extend(facts);
    Ok(owner)
}
