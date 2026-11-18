import { Data } from "effect";

export class McpJsonInputError extends Data.TaggedError("McpJsonInputError")<{
	readonly message: string;
	readonly details: {
		readonly code: "INVALID_JSON" | "INVALID_TOOL_INPUT";
		readonly issues: readonly {
			readonly path: readonly (string | number)[];
			readonly message: string;
		}[];
		readonly omittedIssues: number;
	};
}> {}
