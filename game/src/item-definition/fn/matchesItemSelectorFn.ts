import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Tests one canonical item against the exhaustive selector grammar. */
export const matchesItemSelectorFn = ({
	item,
	selector,
}: {
	readonly item: Pick<ItemSchema.Type, "uid" | "groups">;
	readonly selector: SelectorSchema.Type;
}): boolean => {
	switch (selector.type) {
		case "any":
			return true;
		case "item":
			return selector.itemUid === item.uid;
		case "group":
			return item.groups?.includes(selector.groupUid) ?? false;
		default:
			return selector satisfies never;
	}
};
