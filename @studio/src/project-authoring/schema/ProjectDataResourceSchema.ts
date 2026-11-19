import { ProjectDataRevisionSchema } from "~studio/project-authoring/schema/ProjectDataRevisionSchema";
import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const ProjectDataResourceSchema = ProjectDataIdSchema.extend({
	expectedRevision: ProjectDataRevisionSchema,
	resourceUid: IdSchema,
});
