import { readReactionLineEntriesFn } from "~/reaction/fn/readReactionLineEntriesFn";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { readTimerLineEntriesFn } from "~/item-schedule/fn/readTimerLineEntriesFn";

export namespace readSpaceLineEntriesFn {
	export interface Owner {
		readonly reactions?: readonly ReactionSchema.Type[];
		readonly interval?: IntervalSchema.Type;
		readonly lifetime?: LifetimeSchema.Type;
	}
}

/** Enumerates authored Line bodies relative to the exact Space definition. */
export const readSpaceLineEntriesFn = (space: readSpaceLineEntriesFn.Owner) => [
	...readReactionLineEntriesFn(space),
	...readTimerLineEntriesFn(space),
];
