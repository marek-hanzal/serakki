import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemPatchSchema } from "~/item-authoring/schema/ItemPatchSchema";

/** A single revision pins all replacements; each item is addressed once. */
export const EditItemsInputSchema = z
	.strictObject({
		revision: z.number().int().nonnegative(),
		items: z
			.array(
				z.strictObject({
					itemUid: IdSchema,
					patch: ItemPatchSchema,
				}),
			)
			.min(1)
			.max(20),
	})
	.meta({
		id: "urn:serakki:schema:mcp:edit-items-input",
		$id: "urn:serakki:schema:mcp:edit-items-input",
		title: "Edit items tool input",
		description: "Top-level patches for 1–20 distinct existing items at one project revision.",
		"x-serakki-canonical-validation": [
			"unique-item-uids",
		],
	});
export type EditItemsInputSchema = typeof EditItemsInputSchema;
export namespace EditItemsInputSchema {
	export type Type = z.output<EditItemsInputSchema>;
}
