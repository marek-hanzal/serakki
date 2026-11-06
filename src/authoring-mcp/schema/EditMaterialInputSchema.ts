import { z } from "zod";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const EditMaterialInputSchema = z
	.strictObject({
		token: IdSchema,
		material: MaterialSchema.omit({
			baked: true,
		}).describe(
			"Complete authored record from material_read. UID selects the existing Material. Omit an optional channel to disable it.",
		),
	})
	.meta({
		id: "urn:serakki:schema:mcp:edit-material-input",
		title: "Edit one Material",
		description: "Replace one existing Material by its UID using the current project token.",
	});

export type EditMaterialInputSchema = typeof EditMaterialInputSchema;
export namespace EditMaterialInputSchema {
	export type Type = z.infer<EditMaterialInputSchema>;
}
