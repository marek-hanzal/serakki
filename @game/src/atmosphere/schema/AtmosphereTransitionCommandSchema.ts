import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const AtmosphereTransitionCommandSchema = z
	.object({
		space: RuntimeIdSchema,
		atmosphereUid: IdSchema,
		duration: z
			.number()
			.min(0)
			.max(1440)
			.describe(
				"Game minutes; zero changes immediately and may cancel a running transition.",
			),
	})
	.strict()
	.meta({
		id: "AtmosphereTransitionCommandSchema",
	});
export type AtmosphereTransitionCommandSchema = typeof AtmosphereTransitionCommandSchema;
export namespace AtmosphereTransitionCommandSchema {
	export type Type = z.infer<AtmosphereTransitionCommandSchema>;
}
