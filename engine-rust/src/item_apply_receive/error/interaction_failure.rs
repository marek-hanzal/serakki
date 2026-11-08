#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InteractionBranch {
    Dragged,
    Target,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum InteractionFailure {
    AvailabilityUnmet {
        branch: Option<InteractionBranch>,
        condition_uid: String,
    },
    SubjectChanged {
        branch: InteractionBranch,
        item_id: String,
    },
}
