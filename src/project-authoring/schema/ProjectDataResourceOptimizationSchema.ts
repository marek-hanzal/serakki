import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";

export const ProjectDataResourceOptimizationSchema = ProjectDataIdSchema.extend({
	resourceUid: IdSchema,
	expectedVersion: z.string().min(1),
});
export type ProjectDataResourceOptimizationSchema = typeof ProjectDataResourceOptimizationSchema;
export namespace ProjectDataResourceOptimizationSchema {
	export type Type = z.infer<ProjectDataResourceOptimizationSchema>;
}
