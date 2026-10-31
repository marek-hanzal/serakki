import { z } from "zod";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const SpaceResetOutcomeSchema = z
	.object({
		type: OutcomeEnumSchema.extract([
			"SpaceReset",
		]),
		spaceUid: IdSchema.describe("The board definition applied by this outcome."),
		targetSpaceUid: IdSchema.optional().describe(
			"Optional explicit Board space replaced by this definition; omission uses the outcome origin space.",
		),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "SpaceResetOutcomeSchema",
		description:
			"Replaces an explicit Board space, or the outcome origin space when omitted, and its entire owned runtime state with a definition.",
	});
export type SpaceResetOutcomeSchema = typeof SpaceResetOutcomeSchema;
export namespace SpaceResetOutcomeSchema {
	export type Type = z.infer<SpaceResetOutcomeSchema>;
}
