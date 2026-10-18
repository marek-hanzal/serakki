import { Data } from "effect";

export class MailError extends Data.TaggedError("MailError")<{
	readonly reason: "link" | "code" | "unavailable";
	readonly retryable?: boolean;
	readonly status?: number;
	/** Provider minimum wait in milliseconds; absent or malformed headers leave the caller's backoff. */
	readonly retryAfter?: number;
}> {}
