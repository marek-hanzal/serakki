import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";

export const AtmosphereTransitionCommandSchema = z
	.object({
		space: IdSchema,
		atmosphereUid: IdSchema,
		duration: z
			.number()
			.min(0)
			.max(1440)
			.describe(
				"Game minutes; zero changes immediately and may cancel a running transition.",
			),
		sweep: AtmosphereSweepSchema,
	})
	.strict()
	.meta({
		id: "AtmosphereTransitionCommandSchema",
	});
export type AtmosphereTransitionCommandSchema = typeof AtmosphereTransitionCommandSchema;
export namespace AtmosphereTransitionCommandSchema {
	export type Type = z.infer<AtmosphereTransitionCommandSchema>;
}
