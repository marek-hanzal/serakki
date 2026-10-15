import { Data } from "effect";

/** Refreshed managed cookies still settle when receipt or database completion rejects. */
export class RegistrationCompletionError extends Data.TaggedError("RegistrationCompletionError")<{
	readonly reason: "session" | "acceptance" | "unavailable";
	readonly cookies: readonly string[];
	readonly cause: unknown;
}> {}
