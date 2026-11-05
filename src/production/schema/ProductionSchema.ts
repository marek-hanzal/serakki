import { z } from "zod";
import { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

/** One authored timed use of a Line. The definition and each use have separate identities. */
export const ProductionSchema = z
	.object({
		uid: IdSchema.describe(
			"The immutable UID of this Production, distinct from its referenced Line.",
		),
		line: LineSchema.describe("The Line owned and executed exclusively by this Production."),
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
			.array(InfluenceSchema)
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
		id: "ProductionSchema",
		description: "One timed, optionally Default use of an Item's Line definition.",
	});
export type ProductionSchema = typeof ProductionSchema;
export namespace ProductionSchema {
	export type Type = z.infer<ProductionSchema>;
}
