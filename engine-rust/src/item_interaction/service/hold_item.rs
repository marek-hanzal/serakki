use std::rc::Rc;

use serde_json::Value;

use crate::engine_error::EngineError;
use crate::game_runtime::RuntimeDraft;
use crate::item_hold::ItemHold;
use crate::item_reference::BoardItemReference;
use crate::runtime_identity::RuntimeIdentity;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum HoldUnavailable {
    SourceMissing,
    DefinitionChanged,
    SourceMoved,
    AlreadyHeld { hold_id: String },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum HoldResult {
    Held(ItemHold),
    Unavailable(HoldUnavailable),
}

impl HoldResult {
    /// The TS operation deliberately exposes an unavailable acquisition as null.
    pub fn into_wire_value(self) -> Value {
        match self {
            Self::Held(hold) => serde_json::json!({
                "itemId": hold.item_id,
                "holdId": hold.hold_id,
            }),
            Self::Unavailable(_) => Value::Null,
        }
    }
}

/// Acquiring control preserves the canonical location, revision and active work.
pub fn hold(
    draft: &mut RuntimeDraft,
    reference: &BoardItemReference,
    identity: &mut RuntimeIdentity,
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
            hold_id: hold_id.clone(),
        }));
    }
    let hold = ItemHold {
        item_id: item.id.clone(),
        hold_id: format!("item-hold:{}", identity.issue()?),
    };
    Rc::make_mut(&mut draft.state.items)[index].item_hold_id = Some(hold.hold_id.clone());
    Ok(HoldResult::Held(hold))
}
