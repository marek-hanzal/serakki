import { ProjectDataRevisionSchema } from "~/project-authoring/schema/ProjectDataRevisionSchema";
import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const ProjectDataResourceSchema = ProjectDataIdSchema.extend({
	expectedRevision: ProjectDataRevisionSchema,
	resourceUid: IdSchema,
});
