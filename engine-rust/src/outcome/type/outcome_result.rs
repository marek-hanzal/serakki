use crate::input_plan_failure::InputPlanFailure;
use crate::interaction_failure::InteractionFailure;
use crate::move_failure::MoveFailure;
use crate::prepared_outcome::Placement;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OutcomeContextFailure {
    MissingInteractionTarget,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum OutcomeStatus {
    Accepted,
    Blocked(OutcomeBlock),
}

/// Only these expected admission failures may become a retryable atomic Outcome block.
/// Its diagnostic survives nested tables rather than being collapsed to a boolean.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OutcomeBlock {
    pub reason: OutcomeBlockReason,
    pub message: String,
}

impl OutcomeBlock {
    pub fn new(reason: OutcomeBlockReason, message: impl Into<String>) -> Self {
        Self {
            reason,
            message: message.into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum OutcomeBlockReason {
    ItemHeld {
        item_id: u64,
    },
    OrderUnavailable {
        production_uid: u32,
    },
    MoveBlocked {
        item_id: u64,
        item_uid: u32,
        reason: MoveFailure,
    },
    PlacementUnavailable {
        item_uid: u32,
        space: u64,
        placement: Placement,
        quantity: u64,
        remaining_quantity: u64,
    },
    SpaceNotFound {
        space: Option<u64>,
        space_uid: Option<u32>,
    },
    InteractionUnavailable {
        interaction_uid: u32,
        source_item_id: u64,
        target_item_id: u64,
        rule_index: usize,
        reason: InteractionFailure,
    },
    InputRunPlanInvalid {
        owner_item_id: Option<u64>,
        production_uid: u32,
        input_index: usize,
        item_id: u64,
        reason: InputPlanFailure,
    },
    JobOwnerBusy {
        owner_item_id: u64,
        job_ids: Vec<u64>,
    },
    DropDestinationUnavailable {
        owner_item_id: Option<u64>,
        reason: DropDestinationFailure,
    },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DropDestinationFailure {
    MissingOwner,
    MissingPrevious,
    SelfInventory { item_uid: u32, placement: Placement },
    Full { cause: Box<OutcomeBlock> },
}
