import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** One product line cannot currently start from the locked runtime snapshot. */
export class LineRunUnavailableError extends Data.TaggedError("LineRunUnavailableError")<{
	ownerItemId: IdSchema.Type;
	executionUid: IdSchema.Type;
	reason?: "disabled" | "invalid-runtime" | "input-unavailable" | "units-unavailable";
	inputIndex?: number;
}> {}
