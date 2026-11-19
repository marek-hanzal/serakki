import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

export const CreateMaterialsInputSchema = z
	.strictObject({
		token: OpaqueIdSchema,
		materials: z
			.array(
				MaterialSchema.omit({
					uid: true,
					baked: true,
				}),
			)
			.min(1)
			.max(20)
			.describe(
				"New authored Materials in receipt order. Studio generates UIDs and bake data. One atomic commit; any failure rejects the entire batch.",
			),
	})
	.meta({
		id: "urn:serakki:schema:mcp:create-materials-input",
		title: "Create Materials",
		description:
			"Append 1–20 new Materials using imported Artwork UIDs and one current project token. No existing Material is replaced.",
	});
export type CreateMaterialsInputSchema = typeof CreateMaterialsInputSchema;
export namespace CreateMaterialsInputSchema {
	export type Type = z.infer<CreateMaterialsInputSchema>;
}
