import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const AtmosphereSectionSearchSchema = z.object({
	section: z
		.enum([
			"general",
			"timeline",
			"delete",
		])
		.optional()
		.catch(undefined),
	phaseUid: IdSchema.optional().catch(undefined),
});
