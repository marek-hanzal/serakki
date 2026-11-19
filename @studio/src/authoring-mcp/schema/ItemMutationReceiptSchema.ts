import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Confirms committed Item authoring; identities name request targets, not force-delete cascades. */
export const ItemMutationReceiptSchema = z
	.strictObject({
		status: z.literal("success"),
		token: OpaqueIdSchema.describe(
			"Token for the exact accepted commit. Copy it into the next authoring write.",
		),
		itemUids: z
			.array(IdSchema)
			.min(1)
			.describe(
				"Distinct created or addressed Item UIDs in first occurrence order, including deleted targets.",
			),
		lineUids: z.array(IdSchema).optional().describe("Owned Line UIDs on newly created Items."),
	})
	.meta({
		id: "urn:serakki:schema:mcp:item-mutation-receipt",
		$id: "urn:serakki:schema:mcp:item-mutation-receipt",
		title: "Committed Item mutation receipt",
	});
export type ItemMutationReceiptSchema = typeof ItemMutationReceiptSchema;
export namespace ItemMutationReceiptSchema {
	export type Type = z.output<ItemMutationReceiptSchema>;
}
