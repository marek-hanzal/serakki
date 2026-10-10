import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

export namespace selectItemCollectionFn {
	export type View = "name" | "with-note";
}

/** Restricts the complete ranked catalog before the caller paginates or virtualizes it. */
export const selectItemCollectionFn = ({
	items,
	notedItemUids,
	view,
}: {
	readonly items: ReadonlyArray<ItemSchema.Type>;
	readonly notedItemUids: ReadonlySet<string>;
	readonly view: selectItemCollectionFn.View;
}): ReadonlyArray<ItemSchema.Type> =>
	items.filter((item) => view !== "with-note" || notedItemUids.has(item.uid));
