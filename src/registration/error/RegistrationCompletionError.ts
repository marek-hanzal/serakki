import { Data } from "effect";

/** Refreshed managed cookies still settle when account completion rejects. */
export class RegistrationCompletionError extends Data.TaggedError("RegistrationCompletionError")<{
	readonly cookies: readonly string[];
	readonly cause: unknown;
}> {}
