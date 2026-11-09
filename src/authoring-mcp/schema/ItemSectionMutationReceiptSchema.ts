import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSectionSchema } from "./ItemSectionSchema";
import { ItemMutationReceiptSchema } from "./ItemMutationReceiptSchema";

export const ItemSectionMutationReceiptSchema = ItemMutationReceiptSchema.extend({
	evidenceUri: z.string().optional(),
	evidenceUnavailable: z.string().optional(),
	changes: z.array(
		z.strictObject({
			operation: z.enum([
				"create",
				"replace",
				"delete",
				"order",
				"clear",
			]),
			section: ItemSectionSchema,
			uids: z
				.array(IdSchema)
				.describe(
					"Exact addressed identities in operation order; empty for singleton capabilities.",
				),
		}),
	),
}).meta({
	id: "urn:serakki:schema:mcp:item-section-mutation-receipt",
});
export type ItemSectionMutationReceiptSchema = typeof ItemSectionMutationReceiptSchema;
export namespace ItemSectionMutationReceiptSchema {
	export type Type = z.output<ItemSectionMutationReceiptSchema>;
}
