import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A live Self cannot make progress. The complete caller attempt rolls back. */
export class MoveBlockedError extends Data.TaggedError("MoveBlockedError")<{
	readonly itemId: IdSchema.Type;
	readonly itemUid: IdSchema.Type;
	readonly reason: "held" | "not-on-board" | "no-route" | "no-interaction";
}> {}
