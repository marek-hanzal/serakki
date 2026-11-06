import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemPatchSchema } from "~/item-authoring/schema/ItemPatchSchema";

/** A single token pins all replacements; each item is addressed once. */
export const EditItemsInputSchema = z
	.strictObject({
		token: IdSchema.describe(
			"The token from a current project read or successful authoring receipt.",
		),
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
		description:
			"Top-level patches for 1–20 distinct existing items against one project snapshot.",
		"x-serakki-canonical-validation": [
			"unique-item-uids",
		],
	});
export type EditItemsInputSchema = typeof EditItemsInputSchema;
export namespace EditItemsInputSchema {
	export type Type = z.output<EditItemsInputSchema>;
}
