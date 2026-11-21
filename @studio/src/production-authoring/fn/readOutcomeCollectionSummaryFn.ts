import type { z } from "zod";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

import { readOutcomePresentationFn } from "~studio/production-authoring/fn/readOutcomePresentationFn";

/** Shared authoring labels and searchable identities for outcome sets and rolls. */
export const readOutcomeCollectionSummaryFn = ({
	outcomes,
	ownerItem,
	items,
	groups,
	conditions,
	spaces,
	playlists,
	atmospheres,
	counters,
	readItemLabelFn,
}: Omit<readOutcomePresentationFn.Props, "outcome" | "selfItemUid"> & {
	readonly outcomes: readonly z.infer<typeof OutcomeSchema>[];
}) => {
	const entries = outcomes.map((outcome) =>
		readOutcomePresentationFn({
			selfItemUid: null,
			outcome,
			ownerItem,
			items,
			groups,
			conditions,
			spaces,
			playlists,
			atmospheres,
			counters,
			readItemLabelFn,
		}),
	);
	return {
		entries,
		label: entries.map(({ label }) => label).join(", "),
		searchTerms: entries.flatMap(({ searchTerms }) => searchTerms),
	};
};
