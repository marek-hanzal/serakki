import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeIdKeySchema } from "~/runtime-identity/schema/RuntimeIdKeySchema";
import { AtmosphereTransitionStateSchema } from "~/atmosphere/schema/AtmosphereTransitionStateSchema";

/** Sparse per-instance selection. Every active front retains exactly one valid source, with save-backed simulation progress. */
export const AtmosphereStateBySpaceSchema = z.record(
	RuntimeIdKeySchema,
	z
		.object({
			atmosphereUid: IdSchema,
			transition: AtmosphereTransitionStateSchema.optional(),
		})
		.strict(),
);
