import { z } from "zod";
import { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { TemplateLayoutSchema } from "~/board-template/schema/TemplateLayoutSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

export const EditTemplateInputSchema = z
	.object({
		revision: NonNegativeIntegerSchema,
		templateUid: IdSchema,
		patch: TemplateLayoutSchema.safeExtend({
			title: TemplateSchema.shape.title.optional(),
			atmosphereUid: TemplateSchema.shape.atmosphereUid.optional(),
			width: TemplateSchema.shape.width.optional(),
			height: TemplateSchema.shape.height.optional(),
			board: TemplateSchema.shape.board
				.optional()
				.describe(
					"Complete replacement placements; use edit_template_cells for local changes.",
				),
		})
			.refine((patch) => Object.keys(patch).length > 0, "Supply at least one template field.")
			.meta({
				...TemplateLayoutSchema.meta(),
				minProperties: 1,
				description:
					"JSON Schema describes patch structure; canonical validation also requires distinct cells inside the completed dimensions. Omitted fields come from the saved template; item UIDs must exist in the project.",
			}),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:edit-template-input",
		$id: "urn:serakki:schema:mcp:edit-template-input",
		title: "Edit template input",
		description:
			"Patch one template at an exact project revision. Omitted fields stay unchanged; shrinking never removes cells automatically. UID cannot change.",
	});

export type EditTemplateInputSchema = typeof EditTemplateInputSchema;
export namespace EditTemplateInputSchema {
	export type Type = z.infer<EditTemplateInputSchema>;
}
