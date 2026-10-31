import type { Effect } from "effect";

import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { JobSchema } from "~/line-execution/schema/JobSchema";

/** Item and Job identity reads used by physical ownership traversal in one pinned Runtime. */
export interface RuntimeOwnershipLookup {
	readonly readItemFx: (
		itemId: IdSchema.Type,
	) => Effect.Effect<RuntimeItemSchema.Type, ItemNotFoundError>;
	readonly readJobFx: (jobId: IdSchema.Type) => Effect.Effect<JobSchema.Type | undefined>;
}
