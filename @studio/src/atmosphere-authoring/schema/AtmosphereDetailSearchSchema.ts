import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Route search of the read-only Atmosphere View; invalid keys are dropped rather than failing the route. */
export const AtmosphereDetailSearchSchema = z.object({
	section: z
		.enum([
			"general",
			"timeline",
			"delete",
		])
		.optional()
		.catch(undefined),
	/** The timeline phase an Edit return or a General preview link names; the View reveals it once and drops the key. */
	entryUid: IdSchema.optional().catch(undefined),
});
