import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ItemMutationReceiptSchema } from "~/authoring-mcp/schema/ItemMutationReceiptSchema";

export namespace createItemMutationResultFn {
	export interface Props extends Omit<ItemMutationReceiptSchema.Type, "status"> {
		readonly text: string;
	}
	export interface Result extends CallToolResult {
		readonly structuredContent: ItemMutationReceiptSchema.Type;
	}
}

/** Publishes commit metadata directly, independently of the human-readable acknowledgement. */
export const createItemMutationResultFn = ({
	text,
	revision,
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
		revision,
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
