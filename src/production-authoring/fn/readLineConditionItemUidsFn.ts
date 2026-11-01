import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { readConditionItemUidsFn } from "~/condition/fn/readConditionItemUidsFn";

/** Authored query references for Studio previews and search, without evaluating their requirements. */
export const readLineConditionItemUidsFn = (
	line: Pick<LineSchema.Type, "enable" | "disable">,
	catalog: Pick<ItemSchema.Type, "conditions" | "ruleSets">,
	items: readonly ItemSchema.Type[],
): ReadonlyArray<string> =>
	readConditionItemUidsFn(
		[
			...LineConditionFields.map((field) => line[field]),
		],
		catalog,
		items,
	);
