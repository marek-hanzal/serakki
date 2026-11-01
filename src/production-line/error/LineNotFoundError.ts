import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/**
 * The authored owner does not contain the requested Line definition.
 */
export class LineNotFoundError extends Data.TaggedError("LineNotFoundError")<{
	itemId?: IdSchema.Type;
	spaceUid?: IdSchema.Type;
	lineUid: IdSchema.Type;
}> {}
