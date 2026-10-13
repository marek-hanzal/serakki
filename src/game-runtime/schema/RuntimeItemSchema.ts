import { InventorySpaceSchema } from "~/space/schema/InventorySpaceSchema";
import { z } from "zod";
import { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LocationSchema } from "~/item-location/schema/LocationSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";

/**
 * A hydrated live item that owns its current location.
 */
export const RuntimeItemSchema = z
	.object({
		/**
		 * Stable identity of this live item.
		 */
		id: IdSchema.describe("The stable identity of this live item."),
		/**
		 * Canonical immutable item definition shared with the loaded game.
		 */
		item: ItemSchema.describe(
			"The canonical immutable item definition shared with the loaded game.",
		),
		/**
		 * Current concrete location owned by this live item.
		 */
		location: LocationSchema.describe("The current concrete location owned by this item."),
		/**
		 * Remaining units of this concrete item instance after its first use.
		 *
		 * Undefined means the instance still owns its authored full unit amount.
		 */
		remainingUnits: NonNegativeIntegerSchema.optional().describe(
			"The optional remaining units of this concrete item instance; undefined means the authored full amount.",
		),
		schedule: ScheduleStateSchema.optional(),
		inventories: z
			.record(IdSchema, InventorySpaceSchema)
			.optional()
			.describe("Item-owned Inventory Spaces keyed by their creating template UID."),
		/** Persisted merge random-stream cursor; bookkeeping does not make an item impure. */
		mergeSequence: NonNegativeIntegerSchema.optional().describe(
			"Successful merges owned by this surviving identity; omitted means zero.",
		),
		movementHoldId: IdSchema.optional().describe(
			"Transient player hold suppressing only this identity's own Move; never persisted.",
		),
		/**
		 * Opaque optimistic-concurrency token replaced after command-relevant mutations.
		 *
		 * Passive lifetime aging preserves the token so a pointer gesture does not become
		 * stale every fixed tick. Expiry still removes the exact identity atomically.
		 */
		revision: RevisionSchema.describe(
			"The optimistic-concurrency revision of this live runtime item; passive lifetime aging preserves it.",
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
