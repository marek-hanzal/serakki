import { z } from "zod";

import { ItemSelectorSchema } from "~/item-definition/schema/ItemSelectorSchema";
import { GroupNameSchema } from "~/item-definition/schema/GroupNameSchema";

/**
 * One exact Item definition or one authored membership group.
 */
export const SelectorSchema = z
	.discriminatedUnion("type", [
		ItemSelectorSchema,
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
			"Selects one exact Item UID or one group name. Groups match definition membership; the consumer still owns population, visibility, distance, order and eligibility. A selector never chooses an output definition.",
	});

export type SelectorSchema = typeof SelectorSchema;

export namespace SelectorSchema {
	export type Type = z.infer<SelectorSchema>;
}
