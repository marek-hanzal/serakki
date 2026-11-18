import { Data } from "effect";

/**
 * A resolved drop cannot be placed completely without violating placement rules.
 */
export class PlacementUnavailableError extends Data.TaggedError("PlacementUnavailableError")<{
	reason: PlacementUnavailableError.Reason;
}> {}

export namespace PlacementUnavailableError {
	export const Reason = {
		BoardFull: "board:full",
		OwnInventory: "inventory:self",
	} as const;
	export type Reason = (typeof Reason)[keyof typeof Reason];
}
