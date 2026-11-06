import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { SpaceMaskSchema } from "./SpaceMaskSchema";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";

/** Partial authoring inputs check supplied geometry; completed definitions require every field. */
export const SpaceLayoutSchema = z
	.object({
		width: SizeSchema.shape.width.optional(),
		height: SizeSchema.shape.height.optional(),
		mask: SpaceMaskSchema.optional(),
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
	.superRefine((definition, context) => {
		const disabled = new Set<string>();
		for (const [index, cell] of (definition.mask ?? []).entries()) {
			const key = `${cell.x},${cell.y}`;
			if (
				// biome-ignore lint/plugin/review-long-condition: Each authored axis imposes its own optional bound. Either exceeded axis makes the cell invalid.
				(definition.width !== undefined && cell.x >= definition.width) ||
				(definition.height !== undefined && cell.y >= definition.height)
			) {
				context.addIssue({
					code: "custom",
					path: [
						"mask",
						index,
					],
					message: "Disabled cell is outside the Space dimensions.",
				});
			}
			if (disabled.has(key)) {
				context.addIssue({
					code: "custom",
					path: [
						"mask",
						index,
					],
					message: "Disabled cells must have distinct coordinates.",
				});
			}
			disabled.add(key);
		}
		if (
			definition.width !== undefined &&
			definition.height !== undefined &&
			disabled.size >= definition.width * definition.height
		) {
			context.addIssue({
				code: "custom",
				path: [
					"mask",
				],
				message: "A Space must keep at least one enabled cell.",
			});
		}
		const geometry =
			definition.width === undefined || definition.height === undefined
				? undefined
				: {
						width: definition.width,
						height: definition.height,
						mask: definition.mask ?? [],
					};
		const occupied = new Set<string>();
		for (const [index, cell] of (definition.board ?? []).entries()) {
			const key = `${cell.x},${cell.y}`;
			const outsideWidth = definition.width !== undefined && cell.x >= definition.width;
			const outsideHeight = definition.height !== undefined && cell.y >= definition.height;
			const unavailable =
				geometry === undefined
					? outsideWidth || outsideHeight || disabled.has(key)
					: !isSpaceCellFn({
							geometry,
							position: cell,
						});
			if (unavailable) {
				context.addIssue({
					code: "custom",
					path: [
						"board",
						index,
					],
					message:
						outsideWidth || outsideHeight
							? "Space item is outside its board dimensions."
							: `Space item at ${cell.x}, ${cell.y} is on a disabled cell.`,
				});
			}
			if (occupied.has(key)) {
				context.addIssue({
					code: "custom",
					path: [
						"board",
						index,
					],
					message: "Space items must occupy distinct cells.",
				});
			}
			occupied.add(key);
		}
	})
	.meta({
		"x-serakki-canonical-validation": [
			"definition-board-bounds",
			"distinct-definition-cells",
			"distinct-in-bounds-mask-cells",
			"nonempty-enabled-board",
			"initial-items-on-enabled-cells",
		],
	});

export type SpaceLayoutSchema = typeof SpaceLayoutSchema;
export namespace SpaceLayoutSchema {
	export type Type = z.infer<SpaceLayoutSchema>;
}
