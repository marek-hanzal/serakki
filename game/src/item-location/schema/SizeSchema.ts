import { z } from "zod";

import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";

/**
 * The two-dimensional size of a game grid.
 *
 * Board layouts use the same explicit width-by-height contract.
 */
export const SizeSchema = z
	.object({
		/**
		 * Number of grid cells arranged horizontally.
		 */
		width: PositiveIntegerSchema.max(64).describe(
			"The number of grid cells arranged horizontally, from 1 through 64.",
		),
		/**
		 * Number of grid cells arranged vertically.
		 */
		height: PositiveIntegerSchema.max(64).describe(
			"The number of grid cells arranged vertically, from 1 through 64.",
		),
	})
	.strict()
	.meta({
		id: "grid.SizeSchema",
		description: "The explicit width and height of a two-dimensional game grid.",
	});

export type SizeSchema = typeof SizeSchema;

export namespace SizeSchema {
	export type Type = z.infer<SizeSchema>;
}
