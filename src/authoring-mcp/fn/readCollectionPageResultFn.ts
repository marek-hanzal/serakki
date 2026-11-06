import { readAuthoringTextResultFn } from "~/authoring-mcp/fn/readAuthoringTextResultFn";
import type { CallToolResult } from "@modelcontextprotocol/server";

type ToolCall = {
	readonly name: string;
	readonly arguments: Record<string, unknown>;
};

/** Return the accepted token even when a collection has no navigation. */
export const readCollectionPageResultFn = (
	text: string,
	token: string,
	navigation: {
		readonly previous?: ToolCall;
		readonly continue?: ToolCall;
	},
	matches: readonly Record<string, unknown>[],
	reads: readonly ToolCall[],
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
