import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Route search of the Atmosphere Edit form; invalid keys are dropped rather than failing the route. */
export const AtmosphereFormSearchSchema = z.object({
	section: z
		.enum([
			"general",
			"timeline",
		])
		.optional()
		.catch(undefined),
	/** Deep-links the timeline phase the Edit opens. */
	phaseUid: IdSchema.optional().catch(undefined),
});
