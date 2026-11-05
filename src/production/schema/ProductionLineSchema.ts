import { z } from "zod";
import { ProductionInfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

/** One timed Line with the shared authored identity and Production's execution options. */
export const ProductionLineSchema = LineSchema.extend({
	available: IdSchema.optional().describe(
		"Optional owner-local Condition required for admission and continuation of this Production; omission permits availability.",
	),
	artwork: IdSchema.optional().describe("Optional Artwork shown for this Production."),
	runtimeMs: TimeSchema.describe(
		"Work time in milliseconds before the Line delivers its result; zero adds no work delay.",
	),
	default: z
		.boolean()
		.default(false)
		.describe(
			"The owner's authored Default Production, used by engine consumers as well as player controls.",
		),
	ui: z
		.enum([
			"default",
			"simple",
		])
		.default("default")
		.describe(
			"Default shows the input panel; Simple hides it while retaining the same execution requirements.",
		),
	visible: IdSchema.optional().describe(
		"Optional owner-local Condition required for visibility; omission shows this Production.",
	),
	influences: z
		.array(ProductionInfluenceSchema)
		.refine((values) => new Set(values.map(({ uid }) => uid)).size === values.length, {
			message: "Influence UIDs must be unique within this Production.",
		})
		.meta({
			uniqueItems: true,
		})
		.optional()
		.describe("Ordered inline duration Influences evaluated when this Production starts."),
})
	.strict()
	.meta({
		id: "ProductionLineSchema",
		description: "One timed Line owned by an Item's Production capability.",
	});
export type ProductionLineSchema = typeof ProductionLineSchema;
export namespace ProductionLineSchema {
	export type Type = z.infer<ProductionLineSchema>;
}
