import { z } from "zod";
import { InputSchema } from "~/production-input/schema/InputSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { DescriptionSchema } from "~/game-value/schema/DescriptionSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

/** An atemporal action definition. Its caller owns admission, time and execution state. */
export const LineSchema = z
	.object({
		uid: IdSchema.describe(
			"The immutable UID of this Line definition, unique across the project.",
		),
		title: TitleSchema.describe("The human-readable name of this Line."),
		artwork: IdSchema.optional().describe("Optional Artwork shown for this Line."),
		description: DescriptionSchema.optional().describe("Optional explanation of this Line."),
		enable: IdSchema.describe(
			"The Condition required when the caller admits or continues this Line.",
		),
		disable: IdSchema.describe(
			"The Condition that vetoes admission or continuation when it passes.",
		),
		weight: z
			.number()
			.int()
			.min(1)
			.max(999)
			.default(1)
			.describe(
				"Relative selection weight when a caller chooses one eligible Line from a list.",
			),
		input: z
			.array(InputSchema)
			.describe("The inputs the caller validates and commits before executing this Line."),
		outcome: OutcomeTableSchema.optional().describe(
			"The optional result. A Line may consume its inputs without producing an outcome.",
		),
	})
	.strict()
	.meta({
		id: "LineSchema",
		description:
			"An atemporal Line definition with inputs, availability Conditions and Outcomes.",
	});
export type LineSchema = typeof LineSchema;
export namespace LineSchema {
	export type Type = z.infer<LineSchema>;
}
