import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export class CounterEvaluationError extends Data.TaggedError("CounterEvaluationError")<{
	readonly itemId?: IdSchema.Type;
	readonly counterUid?: IdSchema.Type;
	readonly reason:
		| "invalid-subject"
		| "missing-subject"
		| "missing-origin"
		| "missing-counter"
		| "invalid-bounds"
		| "incompatible-influence";
}> {}
