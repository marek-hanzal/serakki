import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { match } from "ts-pattern";

/** Tests one canonical item against the exhaustive selector grammar. */
export const matchesItemSelectorFn = ({
	item,
	selector,
}: {
	readonly item: ItemSchema.Type;
	readonly selector: SelectorSchema.Type;
}) =>
	match(selector)
		.with(
			{
				type: "item",
			},
			({ itemUid }) => itemUid === item.uid,
		)
		.with(
			{
				type: "group",
			},
			({ group }) => item.groups?.includes(group) ?? false,
		)
		.exhaustive();
