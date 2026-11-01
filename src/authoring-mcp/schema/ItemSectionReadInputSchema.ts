import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSectionSchema } from "./ItemSectionSchema";

export const ItemSectionReadInputSchema = z
	.strictObject({
		itemUid: IdSchema,
		section: ItemSectionSchema,
		uid: IdSchema.optional().describe(
			"One local definition UID; weighted timer references use lineUid. Omit for the section. Not valid for singleton capabilities.",
		),
	})
	.meta({
		id: "urn:serakki:schema:mcp:item-section-read-input",
		description:
			"Read only one authored section or exact local definition and the current project revision.",
	});
export type ItemSectionReadInputSchema = typeof ItemSectionReadInputSchema;
export namespace ItemSectionReadInputSchema {
	export type Type = z.output<ItemSectionReadInputSchema>;
}
