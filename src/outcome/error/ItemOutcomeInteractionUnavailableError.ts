import type { LineSelectionLockConflictError } from "~/outcome/error/LineSelectionLockConflictError";
import type { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import { Data } from "effect";
import type { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import type { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";

/** A positioned output was placed, but its matched interaction cannot settle yet.
 * Lifecycle callers retry the entire owning operation without publishing placement. */
export class ItemOutcomeInteractionUnavailableError extends Data.TaggedError(
	"ItemOutcomeInteractionUnavailableError",
)<{
	readonly cause:
		| MoveBlockedError
		| LineSelectionLockConflictError
		| InteractionUnavailableError
		| InputRunPlanInvalidError
		| DropDestinationUnavailableError
		| ItemStatefulError
		| JobOwnerBusyError
		| SpaceNotFoundError;
}> {}
