import type { CallToolResult } from "@modelcontextprotocol/server";
import { formatMcpToolCallFn } from "~/authoring-mcp/fn/formatMcpToolCallFn";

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
	if (token === undefined || token === currentToken) return undefined;
	const restart = {
		name,
		arguments: {
			...scope,
			page: 1,
		},
	};
	return {
		isError: true,
		content: [
			{
				type: "text",
				text: `Collection publication changed. Start a new read with the same filters.\nRestart: ${formatMcpToolCallFn(restart)}`,
			},
		],
		structuredContent: {
			code: "STALE_PROJECT_SNAPSHOT",
			restart,
		},
	};
};
