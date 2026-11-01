import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A Production UID resolves only in its exact target definition, including actual Self. */
export class OrderReferenceError extends Data.TaggedError("OrderReferenceError")<{
	readonly itemUid: IdSchema.Type;
	readonly productionUid: IdSchema.Type;
}> {}
