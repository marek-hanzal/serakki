import { Data } from "effect";

/** No free address remains in the item-owned Inventory range. */
export class InventorySpaceUnavailableError extends Data.TaggedError(
	"InventorySpaceUnavailableError",
) {}
