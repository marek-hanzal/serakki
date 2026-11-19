import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ItemMutationReceiptSchema } from "~studio/authoring-mcp/schema/ItemMutationReceiptSchema";

export namespace createItemMutationResultFn {
	export interface Props extends Omit<ItemMutationReceiptSchema.Type, "status" | "token"> {
		readonly text: string;
	}
	export interface Result extends CallToolResult {
		readonly structuredContent: Omit<ItemMutationReceiptSchema.Type, "token">;
	}
}

/** Item identities are composed here; the write boundary attaches the accepted commit token. */
export const createItemMutationResultFn = ({
	text,
	itemUids,
	lineUids,
}: createItemMutationResultFn.Props): createItemMutationResultFn.Result => ({
	content: [
		{
			type: "text",
			text,
		},
	],
	structuredContent: {
		status: "success",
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
	},
});
