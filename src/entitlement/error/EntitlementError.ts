import { Data } from "effect";

export class EntitlementError extends Data.TaggedError("EntitlementError")<{
	readonly reason: "unavailable";
}> {}
