import { z } from "zod";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

const cellSchema = z
	.object({
		dx: z
			.int()
			.min(-1)
			.max(1)
			.describe("Horizontal offset from the origin; positive is right."),
		dy: z.int().min(-1).max(1).describe("Vertical offset from the origin; positive is down."),
		expect: z
			.union([
				SelectorSchema,
				z.enum([
					"empty",
					"occupied",
				]),
			])
			.describe(
				"One matching Board Item, any Board occupant, or no Board occupant. An omitted cell is ignored.",
			),
	})
	.strict()
	.refine(({ dx, dy }) => dx !== 0 || dy !== 0, "Choose a neighbor; the center is the origin.")
	.meta({
		id: "rule.PatternCellSchema",
		not: {
			properties: {
				dx: {
					const: 0,
				},
				dy: {
					const: 0,
				},
			},
		},
	});

/** A fixed neighborhood relative to the supplied origin; omitted cells impose no requirement. */
export const PatternRuleSchema = z
	.object({
		type: z.literal("pattern"),
		cells: z
			.array(cellSchema)
			.min(1, "Set at least one neighbor.")
			.max(8)
			.refine(
				(cells) => new Set(cells.map(({ dx, dy }) => `${dx}:${dy}`)).size === cells.length,
				"Each neighbor can have only one requirement.",
			)
			.meta({
				"x-serakki-canonical-validation": [
					"unique-pattern-offsets",
				],
			}),
	})
	.strict()
	.meta({
		id: "PatternRuleSchema",
		description:
			"All configured neighbors in a fixed 3×3 Board pattern must match. The center is the supplied origin. Only direct Board occupants count; empty also matches outside the Board or its usable mask. Evaluation reads the pinned world, without rotation, mirroring or per-cell negation.",
	});

export type PatternRuleSchema = typeof PatternRuleSchema;
export namespace PatternRuleSchema {
	export type Type = z.infer<PatternRuleSchema>;
}
