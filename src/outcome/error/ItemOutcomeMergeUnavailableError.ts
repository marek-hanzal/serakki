import { Data } from "effect";
import type { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import type { MergeTransportUnavailableError } from "~/item-merge/error/MergeTransportUnavailableError";
import type { PreviousSpaceUnavailableError } from "~/item-merge/error/PreviousSpaceUnavailableError";
import type { ItemUnitsUnavailableError } from "~/production-action/error/ItemUnitsUnavailableError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";

/** A positioned output was placed, but its matched merge cannot settle yet.
 * Lifecycle callers retry the entire owning operation without publishing placement. */
export class ItemOutcomeMergeUnavailableError extends Data.TaggedError(
	"ItemOutcomeMergeUnavailableError",
)<{
	readonly cause:
		| ItemStatefulError
		| MergeTransportUnavailableError
		| PreviousSpaceUnavailableError
		| ItemUnitsUnavailableError
		| JobOwnerBusyError
		| SpaceNotFoundError;
}> {}
