/** Stable uint32 C++ wire identities; the high word names the failure family. */
export const EngineErrorCode = {
	InvalidMessage: 0x00010001,
	InvalidNativeArguments: 0x00010002,
	InvalidNativeReceiver: 0x00010003,

	InvalidRuntime: 0x00020001,
	RuntimeInvalidError: 0x00020002,
	CounterEvaluationError: 0x00020003,
	InputRunPlanInvalidError: 0x00020004,

	CheatsDisabled: 0x00030001,
	CheatModeDisabledError: 0x00030002,

	UnsupportedOperation: 0x00040001,

	AdmissionRejected: 0x00050001,
	RuntimeNotEmptyError: 0x00050002,
	ActionLineUnavailableError: 0x00050003,
	PlacementUnavailableError: 0x00050004,
	ConditionEvaluationError: 0x00050005,
	OutcomeContextError: 0x00050006,
	OrderReferenceError: 0x00050007,
	AtmosphereTransitionError: 0x00050008,
	JobNotFoundError: 0x00050009,
	JobNotReadyError: 0x0005000a,
	LineRunUnavailableError: 0x0005000b,
	OrderUnavailableError: 0x0005000c,
	MoveBlockedError: 0x0005000d,
	SpaceNotFoundError: 0x0005000e,
	InteractionUnavailableError: 0x0005000f,
	InteractionSameItemError: 0x00050010,
	InteractionRuleNotFoundError: 0x00050011,
	JobOwnerBusyError: 0x00050012,
	DropDestinationUnavailableError: 0x00050013,

	OwnerUnavailable: 0x00060001,
	ItemNotFoundError: 0x00060002,
	ItemHeldError: 0x00060003,
	InteractionBusy: 0x00060004,
	InteractionRetired: 0x00060005,

	ControlUnavailable: 0x00070001,
	ProductionLineNotFoundError: 0x00070002,

	StaleReference: 0x00080001,
	BoardItemReferenceConflictError: 0x00080002,
	RevisionConflictError: 0x00080003,

	NativeEngineFailure: 0x00090001,
	NativeResourceFailure: 0x00090002,
} as const;
