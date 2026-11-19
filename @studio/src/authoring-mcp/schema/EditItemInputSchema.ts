import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemPatchSchema } from "~studio/item-authoring/schema/ItemPatchSchema";

/** Strict replace patches; omitted fields stay unchanged and null clears optional fields. */
export const EditItemInputSchema = z
	.object({
		itemUid: IdSchema.describe("The immutable item UID returned by item_collection."),
		token: OpaqueIdSchema.describe(
			"The token from a current project read or successful authoring receipt.",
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
		description: "Item identity, snapshot token, and replacement patch.",
	});
export type EditItemInputSchema = typeof EditItemInputSchema;
export namespace EditItemInputSchema {
	export type Type = z.output<EditItemInputSchema>;
}
