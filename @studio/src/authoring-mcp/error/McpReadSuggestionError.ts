import { Data } from "effect";
import type { McpToolCall } from "~studio/authoring-mcp/type/McpToolCall";

/** An unknown read identity with up to three exact "Did you mean" read calls. */
export class McpReadSuggestionError extends Data.TaggedError("McpReadSuggestionError")<{
	readonly message: string;
	readonly suggestions: readonly McpToolCall[];
}> {}
