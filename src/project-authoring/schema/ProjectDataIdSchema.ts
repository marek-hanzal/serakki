import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const ProjectDataIdSchema = z
	.object({
		projectId: IdSchema,
	})
	.strict();
