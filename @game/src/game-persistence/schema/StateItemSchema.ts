import { z } from "zod";
import { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";

/**
 * A persisted live item that owns its current location.
 */
export const StateItemSchema = z
	.object({
		schedule: ScheduleStateSchema.optional(),
		counters: z.record(IdKeySchema, CounterStateSchema).optional(),
		revision: RevisionSchema,
		itemHoldId: RuntimeIdSchema.optional(),
		/**
		 * Stable identity of this live item.
		 */
		id: RuntimeIdSchema.describe("The stable identity of this live item."),
		/**
		 * UID of the canonical item definition restored during hydration.
		 */
		itemUid: IdSchema.describe(
			"The UID of the canonical item definition restored during hydration.",
		),
		/**
		 * Current concrete location owned by this persisted item.
		 */
		location: BoardLocationSchema.describe(
			"The exact Board cell occupied by this persisted item.",
		),
	})
	.strict()
	.meta({
		id: "StateItemSchema",
		description: "A persisted live item that owns its current location.",
	});

export type StateItemSchema = typeof StateItemSchema;

export namespace StateItemSchema {
	export type Type = z.infer<StateItemSchema>;
}
