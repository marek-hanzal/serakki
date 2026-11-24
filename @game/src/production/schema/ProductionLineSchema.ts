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
		outcome: OutcomePlanSchema.describe(
			"The explicit result plan. An empty Sequence consumes inputs and completes without effects.",
		),
		available: IdSchema.optional().describe(
			"Optional Item-local Condition required only to start this recipe. Omission permits start availability.",
		),
		runWhile: IdSchema.optional().describe(
			"Optional Item-local Condition required to start and continue work. Work pauses while this Condition is false.",
		),
		artwork: IdSchema.optional().describe("Optional Artwork shown for this Production Line."),
		runtimeMs: TimeSchema.describe(
			"Fixed work time captured when a Job starts; every Job completes in an eligible Tick, and zero needs no work time but still waits for that Tick.",
		),
		ui: z
			.enum([
				"default",
				"simple",
			])
			.default("default")
			.describe(
				"Default (Detailed in Studio) shows the Line's inputs; simple keeps the work controls and hides the inputs, and the requirements still apply.",
			),
		visible: IdSchema.optional().describe(
			"Optional Item-local Condition required to show this Production Line; omission makes it always visible, and visibility never pauses work.",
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
