import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** An Item definition or runtime instance could not be resolved by identity. */
export class ItemNotFoundError extends Data.TaggedError("ItemNotFoundError")<{
	itemUid?: IdSchema.Type;
	itemId?: IdSchema.Type;
}> {}
