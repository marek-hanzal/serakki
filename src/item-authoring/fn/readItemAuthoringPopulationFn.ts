import type { FormValues } from "~/item-authoring/type/FormValues";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Selectors see the current Item and pending group edits alongside the accepted definitions. */
export const readItemAuthoringPopulationFn = (
	acceptedItems: Iterable<ItemSchema.Type>,
	draft?: FormValues,
): readonly (ItemSchema.Type | FormValues)[] => {
	const items: (ItemSchema.Type | FormValues)[] = [];
	for (const item of acceptedItems) {
		if (item.uid === draft?.uid) continue;
		const groups = draft?.groupMembershipChanges?.[item.uid];
		items.push(
			groups === undefined
				? item
				: {
						...item,
						groups: [
							...groups,
						],
					},
		);
	}
	if (draft !== undefined) items.push(draft);
	return items;
};
