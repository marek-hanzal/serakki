import type { InventorySpaceUnavailableError } from "~/space/error/InventorySpaceUnavailableError";
import { Data } from "effect";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";

/** Receiver relocation was rejected before target effects or merge outcomes began. */
export class MergeTransportUnavailableError extends Data.TaggedError(
	"MergeTransportUnavailableError",
)<{
	readonly cause: PlacementUnavailableError | InventorySpaceUnavailableError;
}> {}
