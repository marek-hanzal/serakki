import type { McpToolCall } from "~studio/authoring-mcp/type/McpToolCall";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";

/** Keep a callable MCP argument object lossless on one text line. */
export const formatMcpToolCallFn = (call: McpToolCall) =>
	`${call.name}(${escapeJsonLineSeparatorsFn(JSON.stringify(call.arguments))})`;
