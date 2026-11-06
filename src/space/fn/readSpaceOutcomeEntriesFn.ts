import { readOutcomePlanEntriesFn } from "~/outcome/fn/readOutcomePlanEntriesFn";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
import { readSpaceLineEntriesFn } from "./readSpaceLineEntriesFn";

/** Enumerates Outcome plans relative to the exact Space definition. */
export const readSpaceOutcomeEntriesFn = (space: readSpaceLineEntriesFn.Owner) =>
	readOutcomePlanEntriesFn(
		readSpaceLineEntriesFn(space),
		readTimerOutcomeEntriesFn(space).map(({ kind, outcome }) => ({
			outcome,
			path: [
				kind,
			],
		})),
	);
