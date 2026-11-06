import { escapeJsonLineSeparatorsFn } from "~/authoring-mcp/fn/escapeJsonLineSeparatorsFn";

/** Keep a callable MCP argument object lossless on one text line. */
export const formatMcpToolCallFn = (call: {
	readonly name: string;
	readonly arguments: Record<string, unknown>;
}) => `${call.name}(${escapeJsonLineSeparatorsFn(JSON.stringify(call.arguments))})`;
