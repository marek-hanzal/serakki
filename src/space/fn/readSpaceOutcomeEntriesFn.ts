import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { readOutcomePlanEntriesFn } from "~/outcome/fn/readOutcomePlanEntriesFn";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
/** Direct plans relative to their exact Space definition. */
export const readSpaceOutcomeEntriesFn = (space: {
	readonly interval?: readonly IntervalSchema.Type[];
}) =>
	readOutcomePlanEntriesFn(
		[],
		[
			...readTimerOutcomeEntriesFn(space),
		],
	);
