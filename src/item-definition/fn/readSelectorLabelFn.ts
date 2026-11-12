import type { GroupSchema } from "~/group/schema/GroupSchema";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Names the authored selection without choosing a representative definition for Group or Any. */
export const readSelectorLabelFn = ({
	selector,
	items,
	groups,
	emptyLabel = "No value selected",
}: {
	readonly selector: SelectorSchema.Type;
	readonly items: ReadonlyMap<string, Pick<ItemSchema.Type, "title">>;
	readonly groups: readonly GroupSchema.Type[];
	readonly emptyLabel?: string;
}): string =>
	match(selector)
		.with(
			{
				type: "any",
			},
			() => "Any",
		)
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
			({ groupUid }) => {
				if (groupUid === "") return emptyLabel;
				const group = groups.find(({ uid }) => uid === groupUid);
				return group === undefined ? `Missing Group: ${groupUid}` : `Group: ${group.title}`;
			},
		)
		.exhaustive();
