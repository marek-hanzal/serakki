import { Data } from "effect";

export class UserAdmissionError extends Data.TaggedError("UserAdmissionError")<{
	readonly reason: "blocked" | "limit" | "unavailable";
	readonly retryAfter?: number;
}> {}
