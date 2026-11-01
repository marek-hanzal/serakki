import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { Data } from "effect";
export class DropDestinationUnavailableError extends Data.TaggedError(
	"DropDestinationUnavailableError",
)<{
	readonly reason:
		| "missing-owner"
		| "missing-previous"
		| "full"
		| "self-inventory"
		| "missing-target"
		| "changed-target";
	readonly ownerItemId?: string;
	readonly targetItemId?: string;
	readonly cause?: PlacementUnavailableError;
}> {}
