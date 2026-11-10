import { readAuthoringTextResultFn } from "~/authoring-mcp/fn/readAuthoringTextResultFn";
import type { McpToolCall } from "~/authoring-mcp/type/McpToolCall";
import type { CallToolResult } from "@modelcontextprotocol/server";

/** Return the accepted token even when a collection has no navigation. */
export const readCollectionPageResultFn = (
	text: string,
	token: string,
	navigation: {
		readonly previous?: McpToolCall;
		readonly continue?: McpToolCall;
	},
	matches: readonly Record<string, unknown>[],
	reads: readonly McpToolCall[],
): CallToolResult =>
	readAuthoringTextResultFn(text, token, {
		...navigation,
		matches,
		...(reads.length === 0
			? {}
			: {
					reads,
				}),
	});
