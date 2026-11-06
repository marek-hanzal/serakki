import { readReactionLineEntriesFn } from "~/reaction/fn/readReactionLineEntriesFn";
import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import { readTimerLineEntriesFn } from "~/item-schedule/fn/readTimerLineEntriesFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import type { ItemLineEntrySchema } from "../schema/ItemLineEntrySchema";

export namespace readItemLineEntriesFn {
	export interface Props {
		itemUid: IdSchema.Type;
		item: ItemSchema.Type;
	}
}

/** Reads every product line owned by one canonical item with stable authoring paths. */
export const readItemLineEntriesFn = ({ itemUid, item }: readItemLineEntriesFn.Props) => [
	...(item.production?.lines ?? []).map(
		(production, index) =>
			({
				line: production,
				path: [
					"items",
					itemUid,
					"production",
					"lines",
					index,
				],
			}) satisfies ItemLineEntrySchema.Type,
	),
	...(item.interactions ?? []).flatMap((interaction, interactionIndex) =>
		(
			[
				"dragged",
				"receiver",
			] as const
		).flatMap((branch) =>
			readInteractionLinesFn(interaction[branch]).map(
				(line, candidateIndex) =>
					({
						line,
						path: [
							"items",
							itemUid,
							"interactions",
							interactionIndex,
							branch,
							candidateIndex,
						],
					}) satisfies ItemLineEntrySchema.Type,
			),
		),
	),
	...[
		...readReactionLineEntriesFn(item),
		...readTimerLineEntriesFn(item),
	].map(
		({ line, path }) =>
			({
				line,
				path: [
					"items",
					itemUid,
					...path,
				],
			}) satisfies ItemLineEntrySchema.Type,
	),
];
