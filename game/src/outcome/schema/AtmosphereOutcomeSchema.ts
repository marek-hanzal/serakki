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
		duration: AtmosphereTransitionCommandSchema.shape.duration,
	})
	.strict()
	.meta({
		id: "AtmosphereOutcomeSchema",
		description:
			"Persistently selects an Atmosphere for one exact origin instance with a fixed left-to-right front over the authored game minutes; zero switches immediately. A different target starts from the previous target, completing any interrupted change. Reapplying the selected target is a no-op.",
	});
export type AtmosphereOutcomeSchema = typeof AtmosphereOutcomeSchema;
export namespace AtmosphereOutcomeSchema {
	export type Type = z.infer<AtmosphereOutcomeSchema>;
}
