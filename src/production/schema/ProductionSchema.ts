import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

/** Production gives an Item a shared queue and owns its timed Lines. */
export const ProductionSchema = z
	.strictObject({
		maxQueueSize: PositiveIntegerSchema.default(1).describe(
			"Maximum accepted active and queued work for this Item.",
		),
		defaultLineUid: IdSchema.optional().describe(
			"UID of the authored default Production Line. It must identify a Line in this Production. Omission leaves the authored selection unset. A player selection may override the authored default at runtime.",
		),
		lines: z
			.array(ProductionLineSchema)
			.default([])
			.describe("Timed Production Lines that use this capability’s queue."),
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
		description:
			"An Item capability that owns the queue, timed Production Lines and an optional authored default.",
	});
export type ProductionSchema = typeof ProductionSchema;
export namespace ProductionSchema {
	export type Type = z.infer<ProductionSchema>;
}
