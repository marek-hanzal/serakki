import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

export const ProjectRefreshPublicationSchema = z
	.object({
		project: ProjectPayloadSchema,
		token: IdSchema,
	})
	.strict();

export type ProjectRefreshPublicationSchema = typeof ProjectRefreshPublicationSchema;
export namespace ProjectRefreshPublicationSchema {
	export type Type = z.infer<ProjectRefreshPublicationSchema>;
}
