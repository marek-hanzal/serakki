import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Expected atomic refusal to act on one transiently held runtime identity. */
export class ItemHeldError extends Data.TaggedError("ItemHeldError")<{
	readonly itemId: IdSchema.Type;
}> {}
