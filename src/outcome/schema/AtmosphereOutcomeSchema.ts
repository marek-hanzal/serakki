import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeEnumSchema } from "./OutcomeEnumSchema";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";

export const AtmosphereOutcomeSchema = z
	.object({
		type: OutcomeEnumSchema.extract([
			"Atmosphere",
		]),
		atmosphereUid: IdSchema.describe(
			"Existing Atmosphere selected for the captured physical-origin Space instance.",
		),
		...OutcomeConditionsSchema.shape,
	})
	.strict()
	.meta({
		id: "AtmosphereOutcomeSchema",
		description:
			"Persistently selects an Atmosphere for one exact origin instance, over one game minute without navigation or advancing time. Different targets smoothly retarget a running transition. Reapplying its selected target is a no-op.",
	});
export type AtmosphereOutcomeSchema = typeof AtmosphereOutcomeSchema;
export namespace AtmosphereOutcomeSchema {
	export type Type = z.infer<AtmosphereOutcomeSchema>;
}
