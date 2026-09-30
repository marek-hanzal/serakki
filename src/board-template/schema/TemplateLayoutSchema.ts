import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Partial authoring inputs check supplied geometry; completed templates require every field. */
export const TemplateLayoutSchema = z
	.object({
		width: SizeSchema.shape.width.optional(),
		height: SizeSchema.shape.height.optional(),
		board: z
			.array(
				z
					.object({
						...PositionSchema.shape,
						itemUid: IdSchema,
					})
					.strict(),
			)
			.optional(),
	})
	.strict()
	.superRefine((template, context) => {
		const occupied = new Set<string>();
		for (const [index, cell] of (template.board ?? []).entries()) {
			const key = `${cell.x},${cell.y}`;
			const outsideWidth = template.width !== undefined && cell.x >= template.width;
			const outsideHeight = template.height !== undefined && cell.y >= template.height;
			if (outsideWidth || outsideHeight) {
				context.addIssue({
					code: "custom",
					path: [
						"board",
						index,
					],
					message: "Template item is outside its board dimensions.",
				});
			}
			if (occupied.has(key)) {
				context.addIssue({
					code: "custom",
					path: [
						"board",
						index,
					],
					message: "Template items must occupy distinct cells.",
				});
			}
			occupied.add(key);
		}
	})
	.meta({
		"x-serakki-canonical-validation": [
			"template-board-bounds",
			"distinct-template-cells",
		],
	});

export type TemplateLayoutSchema = typeof TemplateLayoutSchema;
export namespace TemplateLayoutSchema {
	export type Type = z.infer<TemplateLayoutSchema>;
}
