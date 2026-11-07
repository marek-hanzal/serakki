import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** One runtime Item owns at most one active Job and cannot be consumed while busy. */
export class JobOwnerBusyError extends Data.TaggedError("JobOwnerBusyError")<{
	ownerItemId: IdSchema.Type;
	jobIds: IdSchema.Type[];
}> {}
