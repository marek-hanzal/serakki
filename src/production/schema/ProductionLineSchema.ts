import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { DescriptionSchema } from "~/game-value/schema/DescriptionSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { InputSchema } from "~/production-input/schema/InputSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";

/** A Production Line defines one timed action. Its Item instance can own one active paid Job. */
export const ProductionLineSchema = z
	.object({
		uid: IdSchema.describe(
			"The immutable UID of this Line definition, unique across the project.",
		),
		title: TitleSchema.describe("The human-readable name of this Line."),
		description: DescriptionSchema.optional().describe("Optional explanation of this Line."),
		input: z
			.array(InputSchema)
			.describe("The inputs Production validates and pays atomically when a Job starts."),
		outcome: OutcomePlanSchema.optional().describe(
			"The optional result. A Line may consume its inputs without producing an outcome.",
		),
		available: IdSchema.optional().describe(
			"Optional Item-local Condition required only to start this recipe. Omission permits start availability.",
		),
		runWhile: IdSchema.optional().describe(
			"Optional Item-local Condition required to start and continue work. Work pauses while this Condition is false.",
		),
		artwork: IdSchema.optional().describe("Optional Artwork shown for this Production Line."),
		runtimeMs: TimeSchema.describe(
			"Fixed work time in whole milliseconds, captured when a Job starts. Every Job completes in an eligible Tick; zero needs no work time but still waits for that Tick.",
		),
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
