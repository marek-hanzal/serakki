import { z } from "zod";
import { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";

import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";

/**
 * A hydrated live item that owns its current location.
 */
export const RuntimeItemSchema = z
	.object({
		/**
		 * Stable identity of this live item.
		 */
		id: RuntimeIdSchema.describe("The stable identity of this live item."),
		/**
		 * Canonical immutable item definition shared with the loaded game.
		 */
		item: ItemSchema.describe(
			"The canonical immutable item definition shared with the loaded game.",
		),
		/**
		 * Current concrete location owned by this live item.
		 */
		location: BoardLocationSchema.describe("The exact Board cell occupied by this item."),
		schedule: ScheduleStateSchema.optional(),
		counters: z.record(IdKeySchema, CounterStateSchema).optional(),
		itemHoldId: RuntimeIdSchema.optional().describe(
			"Transient interaction hold locking this exact identity against gameplay actions; never persisted.",
		),
		/**
		 * Opaque optimistic-concurrency token replaced after command-relevant mutations.
		 *
		 * Passive schedule aging preserves the token so a pending semantic intent does not become
		 * stale every fixed tick. Lifecycle Outcomes still mutate the exact identity atomically.
		 */
		revision: RevisionSchema.describe(
			"The optimistic-concurrency revision of this live runtime item; passive schedule aging preserves it.",
		),
	})
	.strict()
	.meta({
		id: "RuntimeItemSchema",
		description: "A hydrated live item that owns its current location.",
	});

export type RuntimeItemSchema = typeof RuntimeItemSchema;

export namespace RuntimeItemSchema {
	export type Type = z.infer<RuntimeItemSchema>;
}
