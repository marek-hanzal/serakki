import { Data } from "effect";

export class McpReadSuggestionError extends Data.TaggedError("McpReadSuggestionError")<{
	readonly message: string;
	readonly matches?: readonly {
		readonly uid: string;
		readonly title: string;
	}[];
	readonly reads: readonly {
		readonly name: string;
		readonly arguments: Record<string, unknown>;
	}[];
}> {}
