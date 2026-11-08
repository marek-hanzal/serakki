import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** The exact live owner no longer exposes an sole Action recipe for a Board start action. */
export class ActionLineUnavailableError extends Data.TaggedError("ActionLineUnavailableError")<{
	ownerItemId: IdSchema.Type;
}> {}
