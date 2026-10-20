import { ProjectDataRevisionSchema } from "~/project-authoring/schema/ProjectDataRevisionSchema";
import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const ProjectDataResourceSchema = ProjectDataIdSchema.extend({
	expectedRevision: ProjectDataRevisionSchema,
	resourceUid: IdSchema,
});
export type ProjectDataResourceSchema = typeof ProjectDataResourceSchema;
export namespace ProjectDataResourceSchema {
	export type Type = z.infer<ProjectDataResourceSchema>;
}
