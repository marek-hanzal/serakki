import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSectionSchema } from "./ItemSectionSchema";

export const ItemSectionReadInputSchema = z
	.strictObject({
		itemUid: IdSchema,
		section: ItemSectionSchema,
		uid: IdSchema.optional().describe(
			"The selected record’s uid, including a Production or weighted Line. Omit to read the whole section. Singleton capabilities have no selectable UID.",
		),
	})
	.meta({
		id: "urn:serakki:schema:mcp:item-section-read-input",
		description:
			"Read only one authored section or exact local definition and the token for the accepted project snapshot.",
	});
export type ItemSectionReadInputSchema = typeof ItemSectionReadInputSchema;
export namespace ItemSectionReadInputSchema {
	export type Type = z.output<ItemSectionReadInputSchema>;
}
