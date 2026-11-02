import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A gameplay interaction requires two distinct runtime item identities. */
export class InteractionSameItemError extends Data.TaggedError("InteractionSameItemError")<{
	readonly itemId: IdSchema.Type;
}> {}
