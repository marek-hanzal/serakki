import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import type { MusicSchema } from "~/game-config/schema/MusicSchema";
import { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";

/** Shared authoring labels and searchable identities for outcome sets and rolls. */
export const readOutcomeCollectionSummaryFn = ({
	outcomes,
	templates,
	playlists,
	readItemLabelFn,
}: {
	readonly outcomes: readonly ProductionDraft.Outcome[];
	readonly templates: readonly TemplateSchema.Type[] | undefined;
	readonly playlists?: MusicSchema.Type["playlists"];
	readonly readItemLabelFn: (itemUid: string, fallback: string) => string;
}) => {
	const entries = outcomes.map((outcome) =>
		readOutcomePresentationFn({
			outcome,
			templates,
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
