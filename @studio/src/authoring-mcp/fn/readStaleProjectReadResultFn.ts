import type { CallToolResult } from "@modelcontextprotocol/server";
import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import type { McpToolCall } from "~studio/authoring-mcp/type/McpToolCall";

/** A read can only continue on the publication from which its call was built. */
export const readStaleProjectReadResultFn = (
	expected: string | number | undefined,
	current: string | number | undefined,
	restart: McpToolCall,
): CallToolResult | undefined => {
	if (expected === undefined || expected === current) return undefined;
	return {
		isError: true,
		content: [
			{
				type: "text",
				text: `Project publication changed. Run discovery again.\nRestart: ${formatMcpToolCallFn(restart)}`,
			},
		],
		structuredContent: {
			code: "STALE_PROJECT_SNAPSHOT",
			restart,
		},
	};
};
