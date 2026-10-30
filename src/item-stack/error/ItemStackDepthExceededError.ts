import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A reversible transformation cannot retain more forms than the runtime limit. */
export class ItemStackDepthExceededError extends Data.TaggedError("ItemStackDepthExceededError")<{
	readonly itemId: IdSchema.Type;
	readonly itemUid: IdSchema.Type;
	readonly depth: number;
	readonly limit: number;
	readonly lineUid?: IdSchema.Type;
	readonly mergeActionId?: string;
}> {}
