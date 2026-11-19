import type { CallToolResult } from "@modelcontextprotocol/server";
import { readStaleProjectReadResultFn } from "~studio/authoring-mcp/fn/readStaleProjectReadResultFn";

/** Reject a page pinned to a different publication and offer a fresh read. */
export const readStaleCollectionPageResultFn = (
	name: string,
	input: {
		readonly page: number;
		readonly token?: string | undefined;
	},
	currentToken: string,
): CallToolResult | undefined => {
	const { token, ...scope } = input;
	return readStaleProjectReadResultFn(token, currentToken, {
		name,
		arguments: {
			...scope,
			page: 1,
		},
	});
};
