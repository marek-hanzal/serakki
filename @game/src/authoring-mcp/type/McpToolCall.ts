/** A follow-up tool invocation returned to an MCP client. */
export type McpToolCall = {
	readonly name: string;
	readonly arguments: Record<string, unknown>;
};
