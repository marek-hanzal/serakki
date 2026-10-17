import { Data } from "effect";

export class MailError extends Data.TaggedError("MailError")<{
	readonly reason: "link" | "unavailable";
	readonly retryable?: boolean;
}> {}
