import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** The captured identity, definition or Board cell no longer names the requested participant. */
export class BoardItemReferenceConflictError extends Data.TaggedError(
	"BoardItemReferenceConflictError",
)<{
	readonly itemId: IdSchema.Type;
}> {}
