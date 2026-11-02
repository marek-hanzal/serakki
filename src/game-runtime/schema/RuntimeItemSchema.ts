import { z } from "zod";
import { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LocationSchema } from "~/item-location/schema/LocationSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { ReactionStateSchema } from "~/reaction/schema/ReactionStateSchema";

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
		schedule: ScheduleStateSchema.optional(),
		counters: z.record(IdSchema, CounterStateSchema).optional(),
		reactions: z.record(IdSchema, ReactionStateSchema).optional(),
		reactionSequence: NonNegativeIntegerSchema.optional().describe(
			"Identity-owned Reaction random cursor, retained only while this exact identity survives independently of local observations.",
		),
		selectedMoveUid: IdSchema.optional().describe(
			"The automatically selected local Move profile on this exact identity. Explicit one-off Moves do not replace it; no target or path is retained.",
		),
		inventories: z
			.record(IdSchema, IdSchema)
			.optional()
			.describe("Item-owned Inventory Spaces keyed by their creating Space UID."),
		/** Persisted interaction random-stream cursor; bookkeeping does not make an item impure. */
		interactionSequence: NonNegativeIntegerSchema.optional().describe(
			"Successful interactions owned by this surviving identity; omitted means zero.",
		),
		movementHoldId: IdSchema.optional().describe(
			"Transient interaction hold suppressing only this identity's own Move; never persisted.",
		),
		/**
		 * Opaque optimistic-concurrency token replaced after command-relevant mutations.
		 *
		 * Passive lifetime aging preserves the token so a pending semantic intent does not become
		 * stale every fixed tick. Lifecycle Outcomes still mutate the exact identity atomically.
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
