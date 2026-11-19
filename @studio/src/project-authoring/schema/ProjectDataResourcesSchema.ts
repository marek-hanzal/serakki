import { ProjectDataRevisionSchema } from "~studio/project-authoring/schema/ProjectDataRevisionSchema";
import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { z } from "zod";

export const ProjectDataResourcesSchema = ProjectDataIdSchema.extend({
	expectedRevision: ProjectDataRevisionSchema,
	resourceUids: z
		.array(IdSchema)
		.min(1)
		.max(4096)
		.refine((ids) => new Set(ids).size === ids.length, "Resource UIDs must be unique."),
});

export type ProjectDataResourcesSchema = typeof ProjectDataResourcesSchema;
export namespace ProjectDataResourcesSchema {
	export type Type = z.infer<ProjectDataResourcesSchema>;
}
