import type { LineSelectionLockConflictError } from "~/outcome/error/LineSelectionLockConflictError";
import type { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import type { ItemOutcomeInteractionUnavailableError } from "~/outcome/error/ItemOutcomeInteractionUnavailableError";

/** Expected rejection of an atomic Outcome attempt; configuration failures retain their own channel. */
export type OutcomeBlock =
	| MoveBlockedError
	| LineSelectionLockConflictError
	| OrderUnavailableError
	| PlacementUnavailableError
	| InteractionUnavailableError
	| InputRunPlanInvalidError
	| ItemStatefulError
	| JobOwnerBusyError
	| DropDestinationUnavailableError
	| SpaceNotFoundError
	| ItemOutcomeInteractionUnavailableError;
