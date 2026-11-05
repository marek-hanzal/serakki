import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** Confirms committed Item authoring; identities name request targets, not force-delete cascades. */
export const ItemMutationReceiptSchema = z
	.strictObject({
		status: z.literal("success"),
		revision: NonNegativeIntegerSchema.describe(
			"The completed repository commit revision. Concurrent writers can still overtake it.",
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
