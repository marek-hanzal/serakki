import { Data } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Starting more work or removing an identity without first aborting its Job requires an idle owner. */
export class JobOwnerBusyError extends Data.TaggedError("JobOwnerBusyError")<{
	ownerItemId: IdSchema.Type;
	jobIds: IdSchema.Type[];
}> {}
