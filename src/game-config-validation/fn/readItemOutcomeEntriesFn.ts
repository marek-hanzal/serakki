import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readTimerOutcomeEntriesFn } from "~/item-schedule/fn/readTimerOutcomeEntriesFn";

import { readOutcomePlanEntriesFn } from "~/outcome/fn/readOutcomePlanEntriesFn";
import { readItemLineEntriesFn } from "./readItemLineEntriesFn";

export namespace readItemOutcomeEntriesFn {
	export interface Props {
		itemUid: IdSchema.Type;
		item: ItemSchema.Type;
	}
}

/** Reads Line and direct timer Outcomes owned by one canonical Item. */
export const readItemOutcomeEntriesFn = ({ itemUid, item }: readItemOutcomeEntriesFn.Props) =>
	readOutcomePlanEntriesFn(
		readItemLineEntriesFn({
			itemUid,
			item,
		}),
		readTimerOutcomeEntriesFn(item).map(({ kind, outcome }) => ({
			outcome,
			path: [
				"items",
				itemUid,
				kind,
			],
		})),
	);
