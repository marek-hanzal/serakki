import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/**
 * An item lookup found no canonical item or no live item at one location.
 */
export class ItemNotFoundError extends Data.TaggedError("ItemNotFoundError")<{
	itemUid?: IdSchema.Type;
	itemId?: IdSchema.Type;
	location?: BoardLocationSchema.Type;
}> {}
