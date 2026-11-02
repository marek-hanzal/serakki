import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Neither the source Apply selectors nor target Receive selectors match the opposite definition. */
export class InteractionRuleNotFoundError extends Data.TaggedError("InteractionRuleNotFoundError")<{
	readonly sourceItemId: IdSchema.Type;
	readonly sourceItemUid: IdSchema.Type;
	readonly targetItemId: IdSchema.Type;
	readonly targetItemUid: IdSchema.Type;
}> {}
