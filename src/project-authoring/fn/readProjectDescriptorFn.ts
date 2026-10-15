import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";

/** A detached catalog summary excludes authored config, Notes and resource bodies. */
export const readProjectDescriptorFn = (
	project: ProjectPayloadSchema.Type,
): ProjectDescriptorSchema.Type => ({
	projectId: project.projectId,
	title: project.title,
	version: {
		...project.version,
	},
	createdAtMs: project.createdAtMs,
	updatedAtMs: project.updatedAtMs,
});
