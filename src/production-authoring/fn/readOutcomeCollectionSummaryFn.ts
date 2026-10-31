import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";

/** Shared authoring labels and searchable identities for outcome sets and rolls. */
export const readOutcomeCollectionSummaryFn = ({
	outcomes,
	conditions,
	spaces,
	playlists,
	readItemLabelFn,
}: {
	readonly outcomes: readonly OutcomeSchema.Type[];
	readonly conditions: readonly ConditionSchema.Type[];
	readonly spaces: readonly SpaceSchema.Type[] | undefined;
	readonly playlists?: MusicSchema.Type["playlists"];
	readonly readItemLabelFn: (itemUid: string, fallback: string) => string;
}) => {
	const entries = outcomes.map((outcome) =>
		readOutcomePresentationFn({
			outcome,
			conditions,
			spaces,
			playlists,
			readItemLabelFn,
		}),
	);
	return {
		entries,
		label: entries.map(({ label }) => label).join(", "),
		searchTerms: entries.flatMap(({ searchTerms }) => searchTerms),
	};
};
