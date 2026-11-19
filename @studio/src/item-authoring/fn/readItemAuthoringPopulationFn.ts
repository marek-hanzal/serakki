import type { FormValues } from "~studio/item-authoring/type/FormValues";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Selectors see only the current Item draft alongside the accepted definitions. */
export const readItemAuthoringPopulationFn = (
	acceptedItems: Iterable<ItemSchema.Type>,
	draft?: FormValues,
): readonly (ItemSchema.Type | FormValues)[] => {
	const items: (ItemSchema.Type | FormValues)[] = [];
	for (const item of acceptedItems) {
		if (item.uid === draft?.uid) continue;
		items.push(item);
	}
	if (draft !== undefined) items.push(draft);
	return items;
};
