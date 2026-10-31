import { z } from "zod";

import { LineReferencesSchema } from "~/production-line/schema/LineReferencesSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";

/**
 * Finite unit supply of one concrete item instance, such as health, resource stock, or uses.
 *
 * Reaching zero can trigger one referenced Line. The chosen Outcomes, rather than
 * the Unit value itself, decide whether the Item stays, changes form or disappears.
 */
export const UnitsSchema = z
	.object({
		/**
		 * Number of units owned by every fresh instance of this canonical item.
		 */
		amount: PositiveIntegerSchema.describe(
			"The positive number of units owned by every fresh item instance.",
		),
		lines: LineReferencesSchema.default([]).describe(
			"Local Line definitions eligible at Unit depletion. Immediate reactions accept no Material inputs; Unit inputs are supported.",
		),
	})
	.strict()
	.meta({
		id: "UnitsSchema",
		description: "A finite unit supply.",
	});

export type UnitsSchema = typeof UnitsSchema;

export namespace UnitsSchema {
	export type Type = z.infer<UnitsSchema>;
}
