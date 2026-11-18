import { IdSchema } from "~/game-value/schema/IdSchema";
import { z } from "zod";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";
import { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
export const SpaceOutcomeSchema = z
	.object({
		available: IdSchema.optional(),
		type: OutcomeEnumSchema.extract([
			"Space",
		]),
		space: SpaceDestinationSchema.describe("The destination Board space."),
	})
	.strict()
	.meta({
		id: "SpaceOutcomeSchema",
		description: "Selects the player's Board space when this outcome settles.",
	});
export type SpaceOutcomeSchema = typeof SpaceOutcomeSchema;
export namespace SpaceOutcomeSchema {
	export type Type = z.infer<SpaceOutcomeSchema>;
}
