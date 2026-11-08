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
    Applied,
    Noop(OutcomeNoop),
    Blocked(OutcomeBlock),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum OutcomeNoop {
    Unchanged,
    SubjectRetired { item_id: String },
    OriginRetired { space: String },
    PlacementOriginRetired { space: String },
    BudgetExhausted,
    InteractionReentry { key: String },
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
    OrderUnavailable {
        production_uid: String,
    },
    MoveBlocked {
        item_id: String,
        item_uid: String,
        reason: MoveFailure,
    },
    PlacementUnavailable {
        item_uid: String,
        space: String,
        placement: Placement,
        quantity: u64,
        remaining_quantity: u64,
    },
    SpaceNotFound {
        space: Option<String>,
        space_uid: Option<String>,
    },
    InteractionUnavailable {
        interaction_uid: String,
        source_item_id: String,
        target_item_id: String,
        rule_index: usize,
        reason: InteractionFailure,
    },
    InputRunPlanInvalid {
        owner_item_id: Option<String>,
        production_uid: Option<String>,
        input_index: Option<usize>,
        item_id: String,
        reason: InputPlanFailure,
    },
    JobOwnerBusy {
        owner_item_id: String,
        job_ids: Vec<String>,
    },
    DropDestinationUnavailable {
        owner_item_id: Option<String>,
        reason: DropDestinationFailure,
    },
    ItemOutcomeInteractionUnavailable {
        cause: Box<OutcomeBlock>,
    },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DropDestinationFailure {
    MissingOwner,
    MissingPrevious,
    SelfInventory,
    Full { cause: Box<OutcomeBlock> },
}
