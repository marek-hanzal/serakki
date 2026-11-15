import { Data } from "effect";

import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/**
 * A write command targeted an entity revision that is no longer current.
 */
export class RevisionConflictError extends Data.TaggedError("RevisionConflictError")<{
	entityId: RuntimeIdSchema.Type;
}> {}
