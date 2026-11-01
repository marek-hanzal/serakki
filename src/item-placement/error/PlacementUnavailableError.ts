import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";

/**
 * A resolved drop cannot be placed completely without violating placement rules.
 */
export class PlacementUnavailableError extends Data.TaggedError("PlacementUnavailableError")<{
	itemUid: IdSchema.Type;
	placement: PlacementSchema.Type;
	quantity: PositiveIntegerSchema.Type;
	reason: PlacementUnavailableError.Reason;
	remainingQuantity: PositiveIntegerSchema.Type;
}> {}

export namespace PlacementUnavailableError {
	export const Reason = {
		BoardFull: "board:full",
		OwnInventory: "inventory:self",
	} as const;
	export type Reason = (typeof Reason)[keyof typeof Reason];
}
