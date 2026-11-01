import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { Data } from "effect";
export class DropDestinationUnavailableError extends Data.TaggedError(
	"DropDestinationUnavailableError",
)<{
	readonly reason: "missing-owner" | "missing-previous" | "full" | "self-inventory";
	readonly ownerItemId?: string;
	readonly cause?: PlacementUnavailableError;
}> {}
