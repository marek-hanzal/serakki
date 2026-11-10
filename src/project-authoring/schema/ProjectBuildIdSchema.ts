import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const ProjectBuildIdSchema = z
	.object({
		projectId: IdSchema,
	})
	.strict();
