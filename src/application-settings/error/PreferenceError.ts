import { Data } from "effect";

export class PreferenceError extends Data.TaggedError("PreferenceError")<{
	readonly operation: string;
	readonly cause: unknown;
}> {
	override get message(): string {
		return `Preference operation failed: ${this.operation}`;
	}
}
