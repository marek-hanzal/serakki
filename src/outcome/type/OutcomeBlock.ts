import type { ItemHeldError } from "~/game-runtime/error/ItemHeldError";
import type { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";

/** Expected rejection of an atomic Outcome attempt; configuration failures retain their own channel. */
export type OutcomeBlock =
	| ItemHeldError
	| MoveBlockedError
	| OrderUnavailableError
	| PlacementUnavailableError
	| InteractionUnavailableError
	| InputRunPlanInvalidError
	| JobOwnerBusyError
	| DropDestinationUnavailableError
	| SpaceNotFoundError;
