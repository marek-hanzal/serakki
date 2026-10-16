import { Data } from "effect";

export class UserRateLimitError extends Data.TaggedError("UserRateLimitError")<{
	readonly reason: "limit" | "unavailable";
	readonly retryAfter: number;
}> {}
