import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const SpaceResetOutcomeSchema = z
	.object({
		available: OutcomeAvailableSchema,
		type: OutcomeEnumSchema.extract([
			"SpaceReset",
		]),
		spaceUid: IdSchema.describe("The board definition applied by this outcome."),
		targetSpaceUid: IdSchema.optional().describe(
			"Named Space whose global instance is replaced; omission replaces the Board where the action happens.",
		),
	})
	.strict()
	.meta({
		id: "SpaceResetOutcomeSchema",
		description:
			"Replaces an explicit Board space, or the outcome origin space when omitted, and its entire owned runtime state with a definition.",
	});
