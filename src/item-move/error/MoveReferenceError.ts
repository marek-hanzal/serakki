import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export class MoveReferenceError extends Data.TaggedError("MoveReferenceError")<{
	readonly itemUid: IdSchema.Type;
	readonly moveUid: IdSchema.Type;
}> {}
