import { readOutcomePlanEntriesFn } from "~/outcome/fn/readOutcomePlanEntriesFn";
import { readSpaceLineEntriesFn } from "./readSpaceLineEntriesFn";

/** Enumerates Outcome plans relative to the exact Space definition. */
export const readSpaceOutcomeEntriesFn = (space: readSpaceLineEntriesFn.Owner) =>
	readOutcomePlanEntriesFn(
		readSpaceLineEntriesFn(space),
		space.lifetime?.type === "sequence"
			? {
					outcome: space.lifetime,
					path: [
						"lifetime",
					],
				}
			: undefined,
	);
