import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readInteractionOutcomeEntriesFn } from "~/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";
import { readReactionOutcomeEntriesFn } from "~/reaction/fn/readReactionOutcomeEntriesFn";

import { readOutcomePlanEntriesFn } from "~/outcome/fn/readOutcomePlanEntriesFn";
import { readItemLineEntriesFn } from "./readItemLineEntriesFn";

export namespace readItemOutcomeEntriesFn {
	export interface Props {
		itemUid: IdSchema.Type;
		item: ItemSchema.Type;
	}
	export interface Entry extends readOutcomePlanEntriesFn.Entry {
		readonly interaction?: {
			readonly rule: Pick<InteractionSchema.Type, "on" | "selector">;
			readonly branch: InteractionSchema.Participant;
		};
	}
}

/** Reads Line and direct Outcomes owned by one canonical Item. */
export const readItemOutcomeEntriesFn = ({
	itemUid,
	item,
}: readItemOutcomeEntriesFn.Props): readonly readItemOutcomeEntriesFn.Entry[] => [
	...readOutcomePlanEntriesFn(
		readItemLineEntriesFn({
			itemUid,
			item,
		}),
		[
			...readTimerOutcomeEntriesFn(item).map(({ kind, outcome }) => ({
				outcome,
				path: [
					kind,
				],
			})),
			...readReactionOutcomeEntriesFn(item),
		].map(({ outcome, path }) => ({
			outcome,
			path: [
				"items",
				itemUid,
				...path,
			],
		})),
	),
	...readInteractionOutcomeEntriesFn(item).map(({ interaction, branch, outcome, path }) => ({
		outcome,
		path: [
			"items",
			itemUid,
			...path,
		],
		interaction: {
			rule: interaction,
			branch,
		},
	})),
];
