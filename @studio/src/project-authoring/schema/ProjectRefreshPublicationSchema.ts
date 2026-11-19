import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

export const ProjectRefreshPublicationSchema = z
	.object({
		project: ProjectPayloadSchema,
		token: OpaqueIdSchema,
	})
	.strict();

export type ProjectRefreshPublicationSchema = typeof ProjectRefreshPublicationSchema;
export namespace ProjectRefreshPublicationSchema {
	export type Type = z.infer<ProjectRefreshPublicationSchema>;
}
