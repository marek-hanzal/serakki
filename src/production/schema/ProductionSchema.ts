import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

/** An Item's timed Lines share queue capacity. */
export const ProductionSchema = z
	.strictObject({
		maxQueueSize: PositiveIntegerSchema.default(1).describe(
			"Maximum accepted active and queued work for this Item.",
		),
		defaultLineUid: IdSchema.optional().describe(
			"UID of the authored Default Line within this Production. Omission leaves no authored Default.",
		),
		lines: z
			.array(ProductionLineSchema)
			.default([])
			.describe("Timed Lines owned by this Production."),
	})
	.refine(
		({ defaultLineUid, lines }) =>
			defaultLineUid === undefined || lines.some(({ uid }) => uid === defaultLineUid),
		{
			path: [
				"defaultLineUid",
			],
			message: "Default Line UID must identify a Line in this Production.",
		},
	)
	.meta({
		id: "ProductionSchema",
		"x-serakki-canonical-validation": [
			"default-line-owned-by-production",
		],
		description: "An Item capability with timed Lines and shared queue capacity.",
	});
export type ProductionSchema = typeof ProductionSchema;
export namespace ProductionSchema {
	export type Type = z.infer<ProductionSchema>;
}
