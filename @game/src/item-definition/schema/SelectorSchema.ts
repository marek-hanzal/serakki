import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";

/**
 * One exact Item definition, one authored membership group, or the consumer's entire population.
 */
export const SelectorSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal("item"),
				itemUid: IdSchema.describe("The immutable UID of the selected canonical Item."),
			})
			.strict(),
		z
			.object({
				type: z.literal("any"),
			})
			.strict(),
		z
			.object({
				type: z.literal("group"),
				groupUid: IdSchema,
			})
			.strict(),
	])
	.meta({
		id: "SelectorSchema",
		description:
			"Selects one exact Item UID, one Group UID, or Any definition. The consumer owns population, visibility, distance, order, self exclusion and eligibility. Any requires a present Item, never an empty cell. A selector never chooses an output definition.",
	});

export type SelectorSchema = typeof SelectorSchema;

export namespace SelectorSchema {
	export type Type = z.infer<SelectorSchema>;
}
