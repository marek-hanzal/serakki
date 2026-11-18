import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

export const EditMaterialInputSchema = z
	.strictObject({
		token: OpaqueIdSchema,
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
