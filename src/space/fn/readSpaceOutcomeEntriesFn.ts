import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { readOutcomePlanEntriesFn } from "~/outcome/fn/readOutcomePlanEntriesFn";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
import { readReactionOutcomeEntriesFn } from "~/reaction/fn/readReactionOutcomeEntriesFn";
/** Direct plans relative to their exact Space definition. */
export const readSpaceOutcomeEntriesFn = (space: {
	readonly interval?: readonly IntervalSchema.Type[];
	readonly reactions?: readonly ReactionSchema.Type[];
}) =>
	readOutcomePlanEntriesFn(
		[],
		[
			...readTimerOutcomeEntriesFn(space),
			...readReactionOutcomeEntriesFn(space),
		],
	);
