import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Exact definition selection; Counter identities belong to the project catalogue. */
export const ItemSelectorSchema = z
	.object({
		type: z.literal("item"),
		itemUid: IdSchema.describe("The immutable UID of the selected canonical Item."),
	})
	.strict()
	.meta({
		id: "ItemSelectorSchema",
		description: "Selects one exact Item definition by immutable UID.",
	});

export type ItemSelectorSchema = typeof ItemSelectorSchema;
export namespace ItemSelectorSchema {
	export type Type = z.infer<ItemSelectorSchema>;
}
