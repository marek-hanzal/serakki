import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Names the authored selection without choosing a representative member for a Group. */
export const readSelectorLabelFn = ({
	selector,
	items,
	emptyLabel = "No value selected",
}: {
	readonly selector: SelectorSchema.Type;
	readonly items: ReadonlyMap<string, Pick<ItemSchema.Type, "title">>;
	readonly emptyLabel?: string;
}): string =>
	match(selector)
		.with(
			{
				type: "item",
			},
			({ itemUid }) =>
				itemUid === ""
					? emptyLabel
					: items.get(itemUid)?.title || `Missing Item: ${itemUid}`,
		)
		.with(
			{
				type: "group",
			},
			({ group }) => (group === "" ? emptyLabel : `Group: ${group}`),
		)
		.exhaustive();
