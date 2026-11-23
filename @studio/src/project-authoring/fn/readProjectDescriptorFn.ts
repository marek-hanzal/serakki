import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";

/** A detached catalog summary excludes authored config and resource bodies. */
export const readProjectDescriptorFn = (
	project: ProjectPayloadSchema.Type,
): ProjectDescriptorSchema.Type => ({
	projectId: project.projectId,
	title: project.config.meta.title,
	version: {
		...project.version,
	},
	createdAtMs: project.createdAtMs,
	updatedAtMs: project.updatedAtMs,
});
