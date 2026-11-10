import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/**
 * A write command targeted an entity revision that is no longer current.
 */
export class RevisionConflictError extends Data.TaggedError("RevisionConflictError")<{
	entityId: IdSchema.Type;
}> {}
