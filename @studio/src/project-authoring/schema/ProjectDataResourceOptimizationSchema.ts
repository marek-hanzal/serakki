import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";

export const ProjectDataResourceOptimizationSchema = ProjectDataIdSchema.extend({
	resourceUid: IdSchema,
	expectedVersion: z.string().min(1),
});
