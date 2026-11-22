import type { ItemMutationReceiptSchema } from "~studio/authoring-mcp/schema/ItemMutationReceiptSchema";

/** Item identities are composed here; the write boundary attaches the accepted commit token. */
export const createItemMutationReceiptFn = ({
	itemUids,
	lineUids,
}: Omit<ItemMutationReceiptSchema.Type, "token">): Omit<
	ItemMutationReceiptSchema.Type,
	"token"
> => ({
	itemUids: [
		...new Set(itemUids),
	],
	...(lineUids === undefined
		? {}
		: {
				lineUids: [
					...new Set(lineUids),
				],
			}),
});
