use serde::Serialize;
use serde_json::{Value, json};

use crate::action_line_failure::ActionLineFailure;
use crate::atmosphere_failure::AtmosphereFailure;
use crate::cheat_item_failure::{CheatCommand, CheatPositionFailure};
use crate::condition_failure::ConditionFailure;
use crate::identity_replay_failure::IdentityReplayFailure;
use crate::interaction_failure::{InteractionBranch, InteractionFailure};
use crate::item_location::BoardLocation;
use crate::line_run_failure::LineRunFailure;
use crate::outcome_result::{
    DropDestinationFailure, OutcomeBlock, OutcomeBlockReason, OutcomeContextFailure,
};
use crate::prepared_outcome::Placement;

fn placement_name(placement: &Placement) -> &'static str {
    match placement {
        Placement::Drop => "drop",
        Placement::Random => "random",
    }
}

fn branch_name(branch: InteractionBranch) -> &'static str {
    match branch {
        InteractionBranch::Dragged => "dragged",
        InteractionBranch::Target => "target",
    }
}

/// These optional native fields mean JS undefined, never an authored null. Only the
/// outer error record is projected; nested Runtime diagnostics retain their exact data.
fn omit_absent(mut data: Value) -> Value {
    data.as_object_mut()
        .expect("Every finite domain error projection constructs an object")
        .retain(|_, value| !value.is_null());
    data
}

fn placement_data(
    item_uid: &str,
    placement: &Placement,
    quantity: u64,
    remaining_quantity: u64,
    reason: &str,
) -> Value {
    json!({
        "itemUid": item_uid,
        "placement": placement_name(placement),
        "quantity": quantity,
        "remainingQuantity": remaining_quantity,
        "reason": reason,
    })
}

fn block_data(reason: &OutcomeBlockReason) -> Option<Value> {
    Some(omit_absent(match reason {
        OutcomeBlockReason::ItemHeld { item_id } => json!({ "itemId": item_id }),
        OutcomeBlockReason::OrderUnavailable { production_uid } => {
            json!({ "productionUid": production_uid })
        }
        OutcomeBlockReason::MoveBlocked {
            item_id,
            item_uid,
            reason,
        } => json!({
            "itemId": item_id,
            "itemUid": item_uid,
            "reason": reason.as_str(),
        }),
        OutcomeBlockReason::PlacementUnavailable {
            item_uid,
            placement,
            quantity,
            remaining_quantity,
            ..
        } => placement_data(
            item_uid,
            placement,
            *quantity,
            *remaining_quantity,
            "board:full",
        ),
        OutcomeBlockReason::SpaceNotFound { space, space_uid } => {
            json!({ "space": space, "spaceUid": space_uid })
        }
        OutcomeBlockReason::InteractionUnavailable {
            interaction_uid,
            reason,
            ..
        } => match reason {
            InteractionFailure::SubjectChanged { branch, .. } => json!({
                "interactionUid": interaction_uid,
                "reason": "subject-changed",
                "branch": branch_name(*branch),
            }),
            InteractionFailure::AvailabilityUnmet { branch, condition } => json!({
                "interactionUid": interaction_uid,
                "reason": "availability-unmet",
                "branch": branch_name(*branch),
                "conditionUid": condition.condition_uid,
                "ruleSetUid": condition.rule_set_uid,
                "ruleIndex": condition.rule_index,
                "hint": condition.hint,
            }),
        },
        OutcomeBlockReason::InputRunPlanInvalid {
            owner_item_id,
            production_uid,
            input_index,
            item_id,
            ..
        } => json!({
            "ownerItemId": owner_item_id,
            "productionUid": production_uid,
            "inputIndex": input_index,
            "itemId": item_id,
        }),
        OutcomeBlockReason::JobOwnerBusy {
            owner_item_id,
            job_ids,
        } => {
            json!({ "ownerItemId": owner_item_id, "jobIds": job_ids })
        }
        OutcomeBlockReason::DropDestinationUnavailable {
            owner_item_id,
            reason,
        } => {
            let (reason, cause) = match reason {
                DropDestinationFailure::MissingOwner => ("missing-owner", None),
                DropDestinationFailure::MissingPrevious => ("missing-previous", None),
                DropDestinationFailure::SelfInventory {
                    item_uid,
                    placement,
                } => {
                    let mut cause = placement_data(item_uid, placement, 1, 1, "inventory:self");
                    cause["_tag"] = json!("PlacementUnavailableError");
                    ("self-inventory", Some(cause))
                }
                DropDestinationFailure::Full { cause } => {
                    let OutcomeBlockReason::PlacementUnavailable {
                        item_uid,
                        placement,
                        quantity,
                        remaining_quantity,
                        ..
                    } = &cause.reason
                    else {
                        return None;
                    };
                    let mut data = placement_data(
                        item_uid,
                        placement,
                        *quantity,
                        *remaining_quantity,
                        "board:full",
                    );
                    data["_tag"] = json!("PlacementUnavailableError");
                    ("full", Some(data))
                }
            };
            json!({ "ownerItemId": owner_item_id, "reason": reason, "cause": cause })
        }
    }))
}

fn condition_data(reason: &ConditionFailure) -> Value {
    match reason {
        ConditionFailure::MissingCondition => json!({ "reason": "missing-condition" }),
        ConditionFailure::EmptyCondition => json!({ "reason": "empty-condition" }),
        ConditionFailure::EmptyRuleset => json!({ "reason": "empty-ruleset" }),
        ConditionFailure::InvalidOrigin => json!({ "reason": "invalid-origin" }),
        ConditionFailure::MissingCounter { counter_uid } => {
            json!({ "reason": "missing-counter", "counterUid": counter_uid })
        }
        ConditionFailure::MissingGroup { group } => {
            json!({ "reason": "missing-group", "group": group })
        }
        ConditionFailure::MissingSpace {
            space_uid,
            atmosphere_uid,
            phase_uid,
        } => json!({
            "reason": "missing-space", "spaceUid": space_uid,
            "atmosphereUid": atmosphere_uid, "phaseUid": phase_uid,
        }),
        ConditionFailure::MissingAtmosphere {
            space_uid,
            atmosphere_uid,
            phase_uid,
        } => json!({
            "reason": "missing-atmosphere", "spaceUid": space_uid,
            "atmosphereUid": atmosphere_uid, "phaseUid": phase_uid,
        }),
        ConditionFailure::MissingAtmospherePhase {
            space_uid,
            atmosphere_uid,
            phase_uid,
        } => json!({
            "reason": "missing-atmosphere-phase", "spaceUid": space_uid,
            "atmosphereUid": atmosphere_uid, "phaseUid": phase_uid,
        }),
    }
}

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
                DomainError::ItemNotFound { .. }
                | DomainError::Blocked(OutcomeBlockReason::ItemHeld { .. }) => {
                    ErrorCode::OwnerUnavailable
                }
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
                DomainError::OutcomeContextMissing { .. } => "OutcomeContextError",
                DomainError::OrderReference { .. } => "OrderReferenceError",
                DomainError::AtmosphereTransition { .. } => "AtmosphereTransitionError",
                DomainError::JobNotFound { .. } => "JobNotFoundError",
                DomainError::JobNotReady { .. } => "JobNotReadyError",
                DomainError::LineRunUnavailable { .. } => "LineRunUnavailableError",
                DomainError::Blocked(reason) => match reason {
                    OutcomeBlockReason::ItemHeld { .. } => "ItemHeldError",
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

    /// Only complete TS domain payloads cross this internal comparison boundary.
    /// Native ownership context that is absent from the TS error is not a wire field.
    fn domain_data(&self) -> Option<Value> {
        let ErrorKind::Domain(domain) = &self.kind else {
            return None;
        };
        Some(omit_absent(match domain.as_ref() {
            DomainError::RuntimeInvalid { result } => json!({ "result": result }),
            DomainError::RuntimeNotEmpty { item_count } => json!({ "itemCount": item_count }),
            DomainError::ActionLineUnavailable { owner_item_id, .. } => {
                json!({ "ownerItemId": owner_item_id })
            }
            DomainError::CheatModeDisabled { command } => json!({
                "command": match command {
                    CheatCommand::SpawnItem => "spawn-item",
                    CheatCommand::RemoveItem => "remove-item",
                    CheatCommand::SetTime => "set-time",
                },
            }),
            DomainError::CheatItemPositionUnavailable { location, reason } => json!({
                "location": location,
                "reason": match reason {
                    CheatPositionFailure::OutOfBounds => "out-of-bounds",
                    CheatPositionFailure::Disabled => "disabled",
                    CheatPositionFailure::Occupied { .. } => "occupied",
                },
            }),
            DomainError::BoardItemReferenceConflict { item_id } => json!({ "itemId": item_id }),
            DomainError::RevisionConflict {
                item_id,
                expected_revision,
                actual_revision,
            } => json!({
                "entityId": item_id,
                "expectedRevision": expected_revision,
                "actualRevision": actual_revision,
            }),
            DomainError::IdentityReplay { reason } => match reason {
                IdentityReplayFailure::Exhausted { consumed, provided } => json!({
                    "reason": "exhausted", "consumed": consumed, "provided": provided,
                }),
                IdentityReplayFailure::Unused { consumed, provided } => json!({
                    "reason": "unused", "consumed": consumed, "provided": provided,
                }),
            },
            DomainError::ItemNotFound { item_id, item_uid } => {
                json!({ "itemId": item_id, "itemUid": item_uid })
            }
            DomainError::ProductionLineNotFound {
                item_id,
                production_uid,
            } => {
                json!({ "itemId": item_id, "productionUid": production_uid })
            }
            DomainError::CounterMissing {
                item_id,
                counter_uid,
            } => json!({
                "itemId": item_id, "counterUid": counter_uid, "reason": "missing-counter",
            }),
            DomainError::ConditionEvaluation {
                definitions_uid,
                condition_uid,
                rule_set_uid,
                rule_index,
                reason,
                ..
            } => {
                let mut data = condition_data(reason);
                data["definitionsUid"] = json!(definitions_uid);
                data["conditionUid"] = json!(condition_uid);
                data["ruleSetUid"] = json!(rule_set_uid);
                data["ruleIndex"] = json!(rule_index);
                data
            }
            DomainError::LightingLocation { space, x, y } => {
                json!({ "space": space, "x": x, "y": y })
            }
            DomainError::OutcomeContextMissing { reason, .. } => json!({
                "reason": match reason {
                    OutcomeContextFailure::MissingInteractionTarget => "missing-interaction-target",
                },
            }),
            DomainError::OrderReference {
                item_uid,
                production_uid,
            } => {
                json!({ "itemUid": item_uid, "productionUid": production_uid })
            }
            DomainError::AtmosphereTransition {
                space,
                atmosphere_uid,
                reason,
            } => {
                json!({ "space": space, "atmosphereUid": atmosphere_uid, "reason": reason.as_str() })
            }
            DomainError::JobNotFound { job_id } => json!({ "jobId": job_id }),
            DomainError::JobNotReady {
                job_id,
                remaining_ms,
            } => {
                json!({ "jobId": job_id, "remainingMs": remaining_ms })
            }
            DomainError::LineRunUnavailable {
                owner_item_id,
                production_uid,
                reason,
            } => {
                let (reason, input_index) = match reason {
                    LineRunFailure::Disabled | LineRunFailure::RunWhileDisabled => {
                        ("disabled", None)
                    }
                    LineRunFailure::InputUnavailable { input_index } => {
                        ("input-unavailable", Some(input_index))
                    }
                };
                json!({
                    "ownerItemId": owner_item_id,
                    "productionUid": production_uid,
                    "reason": reason,
                    "inputIndex": input_index,
                })
            }
            DomainError::Blocked(reason) => return block_data(reason),
        }))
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
            #[serde(rename = "domainData", skip_serializing_if = "Option::is_none")]
            domain_data: Option<Value>,
        }
        WireError {
            code: self.code(),
            message: &self.message,
            domain_tag: self.domain_tag(),
            domain_data: self.domain_data(),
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
