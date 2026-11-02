import { z } from "zod";

import { ItemSelectorSchema } from "~/item-definition/schema/ItemSelectorSchema";
import { GroupNameSchema } from "~/item-definition/schema/GroupNameSchema";

/**
 * One exact Item definition, one authored membership group, or the consumer's entire population.
 */
export const SelectorSchema = z
	.discriminatedUnion("type", [
		ItemSelectorSchema,
		z
			.object({
				type: z.literal("any"),
			})
			.strict(),
		z
			.object({
				type: z.literal("group"),
				group: GroupNameSchema,
			})
			.strict(),
	])
	.meta({
		id: "SelectorSchema",
		description:
			"Selects one exact Item UID, one group name, or Any definition. The consumer owns population, visibility, distance, order, self exclusion and eligibility. Any requires a present Item, never an empty cell. A selector never chooses an output definition.",
	});

export type SelectorSchema = typeof SelectorSchema;

export namespace SelectorSchema {
	export type Type = z.infer<SelectorSchema>;
}
