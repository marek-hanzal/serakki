import type { z } from "zod";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

import { readOutcomePresentationFn } from "~studio/outcome/fn/readOutcomePresentationFn";

/** Shared authoring labels and searchable identities for outcome sets and rolls. */
export const readOutcomeCollectionSummaryFn = ({
	outcomes,
	...context
}: Omit<readOutcomePresentationFn.Props, "outcome" | "selfItemUid"> & {
	readonly outcomes: readonly z.infer<typeof OutcomeSchema>[];
}) => {
	const entries = outcomes.map((outcome) =>
		readOutcomePresentationFn({
			...context,
			selfItemUid: null,
			outcome,
		}),
	);
	return {
		entries,
		label: entries.map(({ label }) => label).join(", "),
		searchTerms: entries.flatMap(({ searchTerms }) => searchTerms),
	};
};
