import { z } from "zod";
import { createModValueSchemaFn } from "~/influence/schema/ModValueSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

/** A Production Line defines one timed action. Its Production owns the queue. */
export const ProductionLineSchema = LineSchema.extend({
	available: IdSchema.optional().describe(
		"Optional Item-local Condition required to admit or continue work on this Production Line. Omission permits availability.",
	),
	artwork: IdSchema.optional().describe("Optional Artwork shown for this Production Line."),
	runtimeMs: createModValueSchemaFn(TimeSchema, z.number().int()).meta({
		id: "DurationModValueSchema",
		description: "Work time in milliseconds and its conditional changes when a Job starts.",
	}),
	ui: z
		.enum([
			"default",
			"simple",
		])
		.default("default")
		.describe(
			"The Default interface shows the input panel. The Simple interface hides it and retains the same execution requirements.",
		),
	visible: IdSchema.optional().describe(
		"Optional Item-local Condition required to show this Production Line. Omission makes the Line visible.",
	),
})
	.strict()
	.meta({
		id: "ProductionLineSchema",
		description: "One timed action in a Production capability.",
	});
export type ProductionLineSchema = typeof ProductionLineSchema;
export namespace ProductionLineSchema {
	export type Type = z.infer<ProductionLineSchema>;
}
