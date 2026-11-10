import { Data } from "effect";

/** A live Self cannot make progress. The complete caller attempt rolls back. */
export class MoveBlockedError extends Data.TaggedError("MoveBlockedError")<{
	readonly reason: "no-route" | "no-interaction";
}> {}
