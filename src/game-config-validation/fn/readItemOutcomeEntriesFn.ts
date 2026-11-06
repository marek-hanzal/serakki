import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { readOutcomePlanEntriesFn } from "~/outcome/fn/readOutcomePlanEntriesFn";
import { readItemLineEntriesFn } from "./readItemLineEntriesFn";

export namespace readItemOutcomeEntriesFn {
	export interface Props {
		itemUid: IdSchema.Type;
		item: ItemSchema.Type;
	}
}

/** Reads line and interaction outputs owned by one canonical item. */
export const readItemOutcomeEntriesFn = ({ itemUid, item }: readItemOutcomeEntriesFn.Props) =>
	readOutcomePlanEntriesFn(
		readItemLineEntriesFn({
			itemUid,
			item,
		}),
		item.lifetime?.type === "sequence"
			? {
					outcome: item.lifetime,
					path: [
						"items",
						itemUid,
						"lifetime",
					],
				}
			: undefined,
	);
