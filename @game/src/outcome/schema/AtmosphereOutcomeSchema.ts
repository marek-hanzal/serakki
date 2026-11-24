import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { z } from "zod";
import { AtmosphereTransitionCommandSchema } from "~/atmosphere/schema/AtmosphereTransitionCommandSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";

export const AtmosphereOutcomeSchema = z
	.object({
		available: OutcomeAvailableSchema,
		type: OutcomeEnumSchema.extract([
			"Atmosphere",
		]),
		atmosphereUid: IdSchema.describe(
			"Atmosphere selected for the action's captured origin room; other rooms stay independent, reapplying the current target keeps its progress, a new target first completes the previous one, and Reset clears the selection.",
		),
		durationMs: AtmosphereTransitionCommandSchema.shape.durationMs,
	})
	.strict()
	.meta({
		id: "AtmosphereOutcomeSchema",
		description:
			"Persistently selects an Atmosphere for one exact origin instance. A positive durationMs runs a fixed left-to-right front in whole game milliseconds. Zero switches immediately. A different selection starts from the previous target. Reapplying the selected target preserves the active transition.",
	});
