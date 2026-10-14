import { AuthoredSpaceSchema } from "~/space/schema/AuthoredSpaceSchema";
import { z } from "zod";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";

import { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";

import { OutcomeRuleSchema } from "./OutcomeRuleSchema";

const BaseItemOutcomeSchema = z
	.object({
		type: OutcomeEnumSchema.extract([
			"Item",
		]),
		/**
		 * ID of the canonical game item emitted by this outcome.
		 */
		itemUid: IdSchema.describe("The ID of the canonical game item emitted by this outcome."),
		/**
		 * Number of this item emitted by the outcome.
		 */
		quantity: QuantitySchema.describe("The quantity emitted by this outcome."),
		/**
		 * Board-placement strategy used after this outcome is resolved.
		 *
		 * The default local drop searches from the source by Manhattan distance.
		 * Regardless of the selected strategy, runtime first checks board capacity.
		 */
		placement: PlacementSchema.default(PlacementSchema.enum.Drop).describe(
			"The board-placement strategy for this outcome; defaults to a local Manhattan-distance drop.",
		),
		space: AuthoredSpaceSchema.optional().describe(
			"Optional destination world space; omission drops around the outcome origin. An explicit destination drops around position when supplied, otherwise around a present return portal or its Board center, without navigation. Random placement uses the destination Board's cells.",
		),
		/**
		 * Rules evaluated after this outcome is selected by a successful roll.
		 *
		 * Every `enable` rule must pass and any applicable `disable` rule prevents
		 * this outcome from being emitted. Rejection does not reroll or replace it.
		 */
		rules: z
			.array(OutcomeRuleSchema)
			.describe("Rules evaluated after this outcome is selected by a successful roll."),
	})
	.strict();

/**
 * A quantity of a canonical game item emitted by a successful roll.
 *
 * The positioned variant requires an explicit destination and local drop. The
 * union owns both canonical admission and its generated JSON Schema contract.
 */
export const ItemOutcomeSchema = z
	.union([
		BaseItemOutcomeSchema.extend({
			position: z.never().optional(),
		}),
		BaseItemOutcomeSchema.extend({
			space: AuthoredSpaceSchema,
			placement: PlacementSchema.extract([
				"Drop",
			]).default(PlacementSchema.enum.Drop),
			position: PositionSchema.describe(
				"Zero-based drop origin in an explicit destination space. After ordinary full-quantity nearest-empty placement, each spawned item attempts the standard directional merge at this address; no matching rule leaves placement unchanged. Authoring validates destination bounds, never occupancy; runtime still places if later dimensions change.",
			),
		}),
	])
	.meta({
		id: "ItemOutcomeSchema",
		description:
			"A canonical game item, quantity, board-placement strategy, and rules for a successful roll's outcome.",
	});

export type ItemOutcomeSchema = typeof ItemOutcomeSchema;

export namespace ItemOutcomeSchema {
	export type Type = z.infer<ItemOutcomeSchema>;
}
