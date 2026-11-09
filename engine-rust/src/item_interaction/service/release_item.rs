use std::rc::Rc;

use crate::game_runtime::RuntimeDraft;
use crate::item_hold::ItemHold;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ReleaseNoop {
    SourceRetired,
    AlreadyReleased,
    SuccessorOwnsHold { hold_id: String },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ReleaseResult {
    Released,
    Noop(ReleaseNoop),
}

/// Cancellation, failed execution and late cleanup release only their exact ownership.
pub fn release(draft: &mut RuntimeDraft, hold: &ItemHold) -> ReleaseResult {
    let Some(index) = draft
        .state
        .items
        .iter()
        .position(|item| item.id == hold.item_id)
    else {
        return ReleaseResult::Noop(ReleaseNoop::SourceRetired);
    };
    let item = &draft.state.items[index];
    match &item.item_hold_id {
        None => ReleaseResult::Noop(ReleaseNoop::AlreadyReleased),
        Some(hold_id) if *hold_id != hold.hold_id => {
            ReleaseResult::Noop(ReleaseNoop::SuccessorOwnsHold {
                hold_id: hold_id.clone(),
            })
        }
        Some(_) => {
            Rc::make_mut(&mut draft.state.items)[index].item_hold_id = None;
            ReleaseResult::Released
        }
    }
}
