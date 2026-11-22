import type { CallToolResult } from "@modelcontextprotocol/server";
import { Order } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { searchFn } from "~studio/item-authoring/fn/searchFn";
import { readCollectionPageFn } from "~studio/authoring-mcp/fn/readCollectionPageFn";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import type { ItemCollectionInputSchema } from "~studio/authoring-mcp/schema/ItemCollectionInputSchema";

/** Filters and pages one item_collection response in title order. */
export const readItemCollectionResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: ItemCollectionInputSchema.Type,
): CallToolResult => {
	const items = Array.from(project.config.itemById.values()).sort((left, right) =>
		Order.String(left.title, right.title),
	);
	const { entries, page } = readCollectionPageFn(
		"item_collection",
		input,
		input.query === undefined ? items : searchFn(items, input.query),
	);
	return readMcpJsonResultFn({
		token: project.token,
		...page,
		items: entries.map(({ uid, title }) => ({
			uid,
			title,
		})),
	});
};
