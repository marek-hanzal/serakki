import { Data } from "effect";

export class AppearanceAccentError extends Data.TaggedError("AppearanceAccentError")<{
	readonly operation: "read";
	readonly cause: unknown;
}> {}
