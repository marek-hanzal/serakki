import { z } from "zod";
import { AtmosphereTransitionCommandSchema } from "~/atmosphere/schema/AtmosphereTransitionCommandSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";

export const AtmosphereOutcomeSchema = z
	.object({
		available: IdSchema.optional(),
		type: OutcomeEnumSchema.extract([
			"Atmosphere",
		]),
		atmosphereUid: IdSchema.describe(
			"Existing Atmosphere selected for the captured physical-origin Space instance.",
		),
		durationMs: AtmosphereTransitionCommandSchema.shape.durationMs,
	})
	.strict()
	.meta({
		id: "AtmosphereOutcomeSchema",
		description:
			"Persistently selects an Atmosphere for one exact origin instance. A positive durationMs runs a fixed left-to-right front in whole game milliseconds. Zero switches immediately. A different selection starts from the previous target. Reapplying the selected target preserves the active transition.",
	});
