use crate::game_runtime::RuntimeDraft;
use crate::item_movement_hold::MovementHold;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ReleaseNoop {
    SourceRetired,
    AlreadyReleased,
    SuccessorOwnsMovement { hold_id: String },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ReleaseResult {
    Released,
    Noop(ReleaseNoop),
}

/// Cancellation, failed execution and late cleanup release only their exact ownership.
pub fn release(draft: &mut RuntimeDraft, hold: &MovementHold) -> ReleaseResult {
    let Some(item) = draft
        .state
        .items
        .iter_mut()
        .find(|item| item.id == hold.item_id)
    else {
        return ReleaseResult::Noop(ReleaseNoop::SourceRetired);
    };
    match &item.movement_hold_id {
        None => ReleaseResult::Noop(ReleaseNoop::AlreadyReleased),
        Some(hold_id) if *hold_id != hold.hold_id => {
            ReleaseResult::Noop(ReleaseNoop::SuccessorOwnsMovement {
                hold_id: hold_id.clone(),
            })
        }
        Some(_) => {
            item.movement_hold_id = None;
            ReleaseResult::Released
        }
    }
}
