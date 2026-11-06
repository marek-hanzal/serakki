import type { CallToolResult } from "@modelcontextprotocol/server";
import { formatMcpToolCallFn } from "~/authoring-mcp/fn/formatMcpToolCallFn";

/** A read can only continue on the publication from which its call was built. */
export const readStaleProjectReadResultFn = (
	expected: string | number | undefined,
	current: string | number | undefined,
	restart: {
		readonly name: string;
		readonly arguments: Record<string, unknown>;
	},
	message = "Project publication changed. Run discovery again.",
): CallToolResult | undefined => {
	if (expected === undefined || expected === current) return undefined;
	return {
		isError: true,
		content: [
			{
				type: "text",
				text: `${message}\nRestart: ${formatMcpToolCallFn(restart)}`,
			},
		],
		structuredContent: {
			code: "STALE_PROJECT_SNAPSHOT",
			restart,
		},
	};
};
