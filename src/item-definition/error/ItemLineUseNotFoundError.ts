import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export class ItemLineUseNotFoundError extends Data.TaggedError("ItemLineUseNotFoundError")<{
	readonly itemId: IdSchema.Type;
	readonly executionUid: IdSchema.Type;
}> {}
