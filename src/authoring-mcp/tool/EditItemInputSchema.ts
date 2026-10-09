import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemPatchSchema } from "~/item-authoring/schema/ItemPatchSchema";

/** Strict replace patches; omitted fields stay unchanged and null clears optional fields. */
export const EditItemInputSchema = z
	.object({
		itemUid: IdSchema.describe("The immutable item UID returned by item_collection."),
		revision: z
			.number()
			.int()
			.nonnegative()
			.optional()
			.describe(
				"Optional project revision returned by item_read (format json). Supply it when replacing structured fields so a stale read is rejected instead of overwriting newer authoring changes.",
			),
		patch: ItemPatchSchema.describe(
			"Top-level replacements. Omitted fields remain unchanged; null clears an optional field.",
		),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:edit-item-input",
		$id: "urn:serakki:schema:mcp:edit-item-input",
		title: "Edit item tool input",
		description: "Identity, revision, and replacement patch for one item.",
	});
export type EditItemInputSchema = typeof EditItemInputSchema;
export namespace EditItemInputSchema {
	export type Type = z.output<EditItemInputSchema>;
}
