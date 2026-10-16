import { Data } from "effect";

export class AuthMailError extends Data.TaggedError("AuthMailError")<{
	readonly reason: "link" | "unavailable";
}> {}
