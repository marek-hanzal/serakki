import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readConditionItemUidsFn } from "~/condition/fn/readConditionItemUidsFn";

/** Authored query references for Studio previews and search, without evaluating their requirements. */
export const readLineConditionItemUidsFn = (
	line: Pick<LineSchema.Type, "available">,
	catalog: Pick<ItemSchema.Type, "conditions">,
	items: readonly ItemSchema.Type[],
): ReadonlyArray<string> =>
	readConditionItemUidsFn(
		[
			...(line.available === undefined
				? []
				: [
						line.available,
					]),
		],
		catalog,
		items,
	);
