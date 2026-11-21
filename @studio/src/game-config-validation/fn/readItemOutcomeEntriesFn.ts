import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readInteractionOutcomeEntriesFn } from "~studio/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readTimerOutcomeEntriesFn } from "~studio/item-schedule/fn/readTimerOutcomeEntriesFn";

import { readOutcomePlanEntriesFn } from "~studio/outcome/fn/readOutcomePlanEntriesFn";
import { readItemLineEntriesFn } from "~/production/fn/readItemLineEntriesFn";

export namespace readItemOutcomeEntriesFn {
	export interface Props {
		itemUid: IdSchema.Type;
		item: ItemSchema.Type;
	}
	export interface Entry extends readOutcomePlanEntriesFn.Entry {
		readonly interaction?: {
			readonly rule: Pick<InteractionSchema.Type, "on" | "selector">;
			readonly branch: InteractionParticipant;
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
		readTimerOutcomeEntriesFn(item).map(({ outcome, path }) => ({
			outcome,
			path: [
				"items",
				String(itemUid),
				...path,
			],
		})),
	),
	...readInteractionOutcomeEntriesFn(item).map(({ interaction, branch, outcome, path }) => ({
		outcome,
		path: [
			"items",
			String(itemUid),
			...path,
		],
		interaction: {
			rule: interaction,
			branch,
		},
	})),
];
