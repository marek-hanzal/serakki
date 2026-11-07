import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** The exact live owner no longer exposes an effective default line for a Board start action. */
export class DefaultLineUnavailableError extends Data.TaggedError("DefaultLineUnavailableError")<{
	ownerItemId: IdSchema.Type;
}> {}
