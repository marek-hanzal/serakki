import { Data } from "effect";
import type { McpToolCall } from "~studio/authoring-mcp/type/McpToolCall";

export class McpReadSuggestionError extends Data.TaggedError("McpReadSuggestionError")<{
	readonly message: string;
	readonly matches?: readonly {
		readonly uid: number;
		readonly title: string;
	}[];
	readonly reads: readonly McpToolCall[];
}> {}
