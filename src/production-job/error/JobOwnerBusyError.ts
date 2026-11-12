import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Captures the owner and paid work that blocked this exact Production start. */
export class JobOwnerBusyError extends Data.TaggedError("JobOwnerBusyError")<{
	readonly ownerItemId: IdSchema.Type;
	readonly jobIds: readonly IdSchema.Type[];
}> {}
