use std::rc::Rc;

use crate::engine_error::EngineError;
use crate::game_runtime::RuntimeDraft;
use crate::item_hold::ItemHold;
use crate::item_reference::BoardItemReference;
use crate::runtime_identity::RuntimeIdAllocator;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum HoldUnavailable {
    SourceMissing,
    DefinitionChanged,
    SourceMoved,
    AlreadyHeld { hold_id: u64 },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum HoldResult {
    Held(ItemHold),
    Unavailable(HoldUnavailable),
}

/// Acquiring control preserves the canonical location, revision and active work.
pub fn hold(
    draft: &mut RuntimeDraft,
    reference: &BoardItemReference,
    identity: &mut RuntimeIdAllocator,
) -> Result<HoldResult, EngineError> {
    let Some(index) = draft
        .state
        .items
        .iter()
        .position(|item| item.id == reference.item_id)
    else {
        return Ok(HoldResult::Unavailable(HoldUnavailable::SourceMissing));
    };
    let item = &draft.state.items[index];
    if item.item_uid != reference.item_uid {
        return Ok(HoldResult::Unavailable(HoldUnavailable::DefinitionChanged));
    }
    if item.location != reference.location {
        return Ok(HoldResult::Unavailable(HoldUnavailable::SourceMoved));
    }
    if !item.is_available() {
        let hold_id = item
            .item_hold_id
            .as_ref()
            .expect("Unavailable Item owns a hold");
        return Ok(HoldResult::Unavailable(HoldUnavailable::AlreadyHeld {
            hold_id: *hold_id,
        }));
    }
    let hold = ItemHold {
        item_id: item.id,
        hold_id: identity.issue()?,
    };
    Rc::make_mut(&mut draft.state.items)[index].item_hold_id = Some(hold.hold_id);
    Ok(HoldResult::Held(hold))
}
