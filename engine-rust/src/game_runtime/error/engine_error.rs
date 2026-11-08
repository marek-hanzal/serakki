use serde::Serialize;

use crate::action_line_failure::ActionLineFailure;
use crate::atmosphere_failure::AtmosphereFailure;
use crate::cheat_item_failure::{CheatCommand, CheatPositionFailure};
use crate::condition_failure::ConditionFailure;
use crate::identity_replay_failure::IdentityReplayFailure;
use crate::item_location::BoardLocation;
use crate::line_run_failure::LineRunFailure;
use crate::outcome_result::{OutcomeBlock, OutcomeBlockReason, OutcomeContextFailure};

/// Wire vocabulary belongs only to serialization. Runtime decisions use ErrorKind.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ErrorCode {
    InvalidMessage,
    InvalidRuntime,
    CheatsDisabled,
    UnsupportedOperation,
    AdmissionRejected,
    OwnerUnavailable,
    ControlUnavailable,
    StaleReference,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ErrorKind {
    InvalidMessage,
    InvalidRuntime,
    CheatsDisabled,
    UnsupportedOperation,
    Domain(Box<DomainError>),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DomainError {
    RuntimeInvalid {
        result: crate::runtime_check_result::RuntimeCheckResult,
    },
    RuntimeNotEmpty {
        item_count: usize,
    },
    ActionLineUnavailable {
        owner_item_id: String,
        reason: ActionLineFailure,
    },
    CheatModeDisabled {
        command: CheatCommand,
    },
    CheatItemPositionUnavailable {
        location: BoardLocation,
        reason: CheatPositionFailure,
    },
    BoardItemReferenceConflict {
        item_id: String,
    },
    RevisionConflict {
        item_id: String,
        expected_revision: String,
        actual_revision: String,
    },
    IdentityReplay {
        reason: IdentityReplayFailure,
    },
    ItemNotFound {
        item_id: Option<String>,
        item_uid: Option<String>,
    },
    ProductionLineNotFound {
        item_id: String,
        production_uid: String,
    },
    CounterMissing {
        item_id: String,
        counter_uid: String,
    },
    ConditionEvaluation {
        definitions_uid: String,
        subject_item_id: String,
        condition_uid: String,
        rule_set_uid: Option<String>,
        rule_index: Option<usize>,
        reason: ConditionFailure,
    },
    LightingLocation {
        space: String,
        x: u64,
        y: u64,
    },
    ReactionStateMissing {
        item_id: String,
        item_uid: String,
        reaction_uid: String,
    },
    OutcomeContextMissing {
        item_id: String,
        reason: OutcomeContextFailure,
    },
    OrderReference {
        item_uid: String,
        production_uid: String,
    },
    AtmosphereTransition {
        space: String,
        atmosphere_uid: String,
        reason: AtmosphereFailure,
    },
    JobNotFound {
        job_id: String,
    },
    JobNotReady {
        job_id: String,
        remaining_ms: u64,
    },
    LineRunUnavailable {
        owner_item_id: String,
        production_uid: String,
        reason: LineRunFailure,
    },
    Blocked(OutcomeBlockReason),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EngineError {
    pub kind: ErrorKind,
    pub message: String,
}

impl EngineError {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }

    pub fn domain(error: DomainError, message: impl Into<String>) -> Self {
        Self::new(ErrorKind::Domain(Box::new(error)), message)
    }

    pub fn blocked(reason: OutcomeBlockReason, message: impl Into<String>) -> Self {
        Self::domain(DomainError::Blocked(reason), message)
    }

    pub fn into_outcome_block(self) -> Result<OutcomeBlock, Self> {
        match self.kind {
            ErrorKind::Domain(domain) => {
                if let DomainError::Blocked(reason) = *domain {
                    Ok(OutcomeBlock {
                        reason,
                        message: self.message,
                    })
                } else {
                    Err(Self {
                        kind: ErrorKind::Domain(domain),
                        message: self.message,
                    })
                }
            }
            ErrorKind::InvalidMessage
            | ErrorKind::InvalidRuntime
            | ErrorKind::CheatsDisabled
            | ErrorKind::UnsupportedOperation => Err(self),
        }
    }

    pub fn code(&self) -> ErrorCode {
        match &self.kind {
            ErrorKind::InvalidMessage => ErrorCode::InvalidMessage,
            ErrorKind::InvalidRuntime => ErrorCode::InvalidRuntime,
            ErrorKind::CheatsDisabled => ErrorCode::CheatsDisabled,
            ErrorKind::UnsupportedOperation => ErrorCode::UnsupportedOperation,
            ErrorKind::Domain(domain) => match domain.as_ref() {
                DomainError::RuntimeInvalid { .. } => ErrorCode::InvalidRuntime,
                DomainError::CheatModeDisabled { .. } => ErrorCode::CheatsDisabled,
                DomainError::BoardItemReferenceConflict { .. }
                | DomainError::RevisionConflict { .. } => ErrorCode::StaleReference,
                DomainError::IdentityReplay { .. } => ErrorCode::UnsupportedOperation,
                DomainError::ItemNotFound { .. } => ErrorCode::OwnerUnavailable,
                DomainError::ProductionLineNotFound { .. } => ErrorCode::ControlUnavailable,
                DomainError::CounterMissing { .. }
                | DomainError::Blocked(OutcomeBlockReason::InputRunPlanInvalid { .. }) => {
                    ErrorCode::InvalidRuntime
                }
                DomainError::RuntimeNotEmpty { .. }
                | DomainError::ActionLineUnavailable { .. }
                | DomainError::CheatItemPositionUnavailable { .. }
                | DomainError::ConditionEvaluation { .. }
                | DomainError::LightingLocation { .. }
                | DomainError::ReactionStateMissing { .. }
                | DomainError::OutcomeContextMissing { .. }
                | DomainError::OrderReference { .. }
                | DomainError::AtmosphereTransition { .. }
                | DomainError::JobNotFound { .. }
                | DomainError::JobNotReady { .. }
                | DomainError::LineRunUnavailable { .. }
                | DomainError::Blocked(
                    OutcomeBlockReason::OrderUnavailable { .. }
                    | OutcomeBlockReason::MoveBlocked { .. }
                    | OutcomeBlockReason::PlacementUnavailable { .. }
                    | OutcomeBlockReason::SpaceNotFound { .. }
                    | OutcomeBlockReason::InteractionUnavailable { .. }
                    | OutcomeBlockReason::JobOwnerBusy { .. }
                    | OutcomeBlockReason::DropDestinationUnavailable { .. },
                ) => ErrorCode::AdmissionRejected,
            },
        }
    }

    fn domain_tag(&self) -> Option<&'static str> {
        match &self.kind {
            ErrorKind::InvalidMessage
            | ErrorKind::InvalidRuntime
            | ErrorKind::CheatsDisabled
            | ErrorKind::UnsupportedOperation => None,
            ErrorKind::Domain(domain) => Some(match domain.as_ref() {
                DomainError::RuntimeInvalid { .. } => "RuntimeInvalidError",
                DomainError::RuntimeNotEmpty { .. } => "RuntimeNotEmptyError",
                DomainError::ActionLineUnavailable { .. } => "ActionLineUnavailableError",
                DomainError::CheatModeDisabled { .. } => "CheatModeDisabledError",
                DomainError::CheatItemPositionUnavailable { .. } => {
                    "CheatItemPositionUnavailableError"
                }
                DomainError::BoardItemReferenceConflict { .. } => "BoardItemReferenceConflictError",
                DomainError::RevisionConflict { .. } => "RevisionConflictError",
                DomainError::IdentityReplay { .. } => "IdentityReplayError",
                DomainError::ItemNotFound { .. } => "ItemNotFoundError",
                DomainError::ProductionLineNotFound { .. } => "ProductionLineNotFoundError",
                DomainError::CounterMissing { .. } => "CounterEvaluationError",
                DomainError::ConditionEvaluation { .. } => "ConditionEvaluationError",
                DomainError::LightingLocation { .. } => "LightingLocationError",
                DomainError::ReactionStateMissing { .. } => "ReactionEvaluationError",
                DomainError::OutcomeContextMissing { .. } => "OutcomeContextError",
                DomainError::OrderReference { .. } => "OrderReferenceError",
                DomainError::AtmosphereTransition { .. } => "AtmosphereTransitionError",
                DomainError::JobNotFound { .. } => "JobNotFoundError",
                DomainError::JobNotReady { .. } => "JobNotReadyError",
                DomainError::LineRunUnavailable { .. } => "LineRunUnavailableError",
                DomainError::Blocked(reason) => match reason {
                    OutcomeBlockReason::OrderUnavailable { .. } => "OrderUnavailableError",
                    OutcomeBlockReason::MoveBlocked { .. } => "MoveBlockedError",
                    OutcomeBlockReason::PlacementUnavailable { .. } => "PlacementUnavailableError",
                    OutcomeBlockReason::SpaceNotFound { .. } => "SpaceNotFoundError",
                    OutcomeBlockReason::InteractionUnavailable { .. } => {
                        "InteractionUnavailableError"
                    }
                    OutcomeBlockReason::InputRunPlanInvalid { .. } => "InputRunPlanInvalidError",
                    OutcomeBlockReason::JobOwnerBusy { .. } => "JobOwnerBusyError",
                    OutcomeBlockReason::DropDestinationUnavailable { .. } => {
                        "DropDestinationUnavailableError"
                    }
                },
            }),
        }
    }
}

impl From<OutcomeBlock> for EngineError {
    fn from(block: OutcomeBlock) -> Self {
        Self::blocked(block.reason, block.message)
    }
}

impl Serialize for EngineError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        #[derive(Serialize)]
        struct WireError<'a> {
            code: ErrorCode,
            message: &'a str,
            #[serde(rename = "domainTag", skip_serializing_if = "Option::is_none")]
            domain_tag: Option<&'static str>,
        }
        WireError {
            code: self.code(),
            message: &self.message,
            domain_tag: self.domain_tag(),
        }
        .serialize(serializer)
    }
}

impl std::fmt::Display for EngineError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for EngineError {}
