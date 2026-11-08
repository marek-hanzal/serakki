use crate::engine_error::{DomainError, EngineError};
use crate::game_persistence::CheckpointState;
use crate::item_reference::{BoardItemReference, ExactItemReference};
use crate::runtime_item::RuntimeItem;

pub fn read_semantic<'a>(
    state: &'a CheckpointState,
    reference: &BoardItemReference,
) -> Result<&'a RuntimeItem, EngineError> {
    state
        .items
        .iter()
        .find(|item| item.id == reference.item_id)
        .filter(|item| item.item_uid == reference.item_uid && item.location == reference.location)
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::BoardItemReferenceConflict {
                    item_id: reference.item_id.clone(),
                },
                "The Item no longer has the selected identity and location.",
            )
        })
}

pub fn read_exact<'a>(
    state: &'a CheckpointState,
    reference: &ExactItemReference,
) -> Result<&'a RuntimeItem, EngineError> {
    let item = state
        .items
        .iter()
        .find(|item| item.id == reference.item_id)
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(reference.item_id.clone()),
                    item_uid: None,
                },
                "The command Item is missing.",
            )
        })?;
    if item.revision != reference.revision {
        return Err(EngineError::domain(
            DomainError::RevisionConflict {
                item_id: item.id.clone(),
                expected_revision: reference.revision.clone(),
                actual_revision: item.revision.clone(),
            },
            "The Item reference is stale.",
        ));
    }
    Ok(item)
}
