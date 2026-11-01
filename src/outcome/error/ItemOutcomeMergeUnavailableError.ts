import type { MergeUnavailableError } from "~/item-merge/error/MergeUnavailableError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import { Data } from "effect";
import type { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";

/** A positioned output was placed, but its matched merge cannot settle yet.
 * Lifecycle callers retry the entire owning operation without publishing placement. */
export class ItemOutcomeMergeUnavailableError extends Data.TaggedError(
	"ItemOutcomeMergeUnavailableError",
)<{
	readonly cause:
		| MergeUnavailableError
		| InputRunPlanInvalidError
		| DropDestinationUnavailableError
		| ItemStatefulError
		| JobOwnerBusyError
		| SpaceNotFoundError;
}> {}
