import { z } from "zod";
import { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { TemplateLayoutSchema } from "~/board-template/schema/TemplateLayoutSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

export const CreateTemplateInputSchema = TemplateLayoutSchema.safeExtend({
	revision: NonNegativeIntegerSchema.describe(
		"Project revision from template_collection or project.",
	),
	title: TemplateSchema.shape.title,
	atmosphereUid: TemplateSchema.shape.atmosphereUid,
	width: TemplateSchema.shape.width
		.optional()
		.describe("Defaults to the project's fallback width."),
	height: TemplateSchema.shape.height
		.optional()
		.describe("Defaults to the project's fallback height."),
	board: TemplateSchema.shape.board.default([]),
}).meta({
	...TemplateLayoutSchema.meta(),
	id: "urn:serakki:schema:mcp:create-template-input",
	$id: "urn:serakki:schema:mcp:create-template-input",
	title: "Create template input",
	description:
		"Create one board template with a generated immutable UID. Coordinates are zero-based. JSON Schema describes structure; canonical validation also requires distinct cells inside the completed dimensions. Omitted dimensions use project defaults; item UIDs must exist in the project.",
});

export type CreateTemplateInputSchema = typeof CreateTemplateInputSchema;
export namespace CreateTemplateInputSchema {
	export type Type = z.infer<CreateTemplateInputSchema>;
}
