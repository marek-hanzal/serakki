import { z } from "zod";

import { MaterialQuantitySchema } from "./MaterialQuantitySchema";
import { QuerySchema } from "~/item-query/schema/QuerySchema";

import { TypeSchema } from "./TypeSchema";
import { ModeSchema } from "./ModeSchema";

/**
 * A directly delivered material item required by a product line.
 *
 * The matching items are committed to the active job. `consume` destroys passive
 * owned state at start and discards the committed root at completion; `reserve`
 * retains the same live instance and relocates it after completion. Quantity
 * aggregates every item matched by the selector.
 * Immediate consumers select available Board materials directly; Consume spends
 * them in the atomic attempt and Reserve checks presence without relocation.
 */
export const MaterialSchema = z
	.object({
		/**
		 * Identifies this input as a directly delivered material item.
		 */
		type: TypeSchema.extract([
			"Materials",
		]).describe("Identifies this input as a directly delivered material item."),
		/**
		 * Canonical item accepted by this input.
		 */
		query: QuerySchema.describe(
			"The required item and search scope. Production uses it for automatic delivery; Reaction selects available Board items immediately. Manual Production delivery uses only the selector.",
		),
		/**
		 * Whether this input is consumed or temporarily reserved by the line.
		 *
		 * A reserved input retains the same live instance in reserved scope and uses
		 * canonical existing-item placement when work completes. A consumed input
		 * discards passive owned state when the job starts and its committed root when
		 * the job completes. Expired material may abort an active job whose
		 * remaining committed quantity no longer satisfies this input's minimum.
		 */
		mode: ModeSchema.default(ModeSchema.enum.Consume).describe(
			"Consume spends the selected items. Production reserves retain and return them after work; an immediate Reaction reserve checks presence and leaves them in place. Defaults to consume.",
		),
		/**
		 * Exact or bounded total amount accepted by this input.
		 *
		 * The amount aggregates every material item that matches this selector. A
		 * range quantity expresses the optional amount above the required minimum.
		 */
		quantity: MaterialQuantitySchema.describe(
			"Total material for one run. Minimum may be zero; omitted maximum takes every available match.",
		),
	})
	.strict()
	.meta({
		id: "input.MaterialSchema",
		description: "A directly delivered material item required by a product line.",
	});

export type MaterialSchema = typeof MaterialSchema;

export namespace MaterialSchema {
	export type Type = z.infer<MaterialSchema>;
}
