import { LineSelectionLockSchema } from "~/production-line/schema/LineSelectionLockSchema";
import { z } from "zod";
import { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";

/**
 * A persisted live item that owns its current location.
 */
export const StateItemSchema = z
	.object({
		schedule: ScheduleStateSchema.optional(),
		lineSelectionLocks: z.record(IdSchema, LineSelectionLockSchema).optional(),
		counters: z.record(IdSchema, CounterStateSchema).optional(),
		reactions: z.record(IdSchema, ReactionStateSchema).optional(),
		reactionSequence: NonNegativeIntegerSchema.optional(),
		inventories: z
			.record(IdSchema, IdSchema)
			.optional()
			.describe("Item-owned Inventory Spaces keyed by their creating Space UID."),
		interactionSequence: NonNegativeIntegerSchema.optional().describe(
			"Successful interactions owned by this surviving identity; omitted means zero.",
		),
		/**
		 * Stable identity of this live item.
		 */
		id: IdSchema.describe("The stable identity of this live item."),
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
