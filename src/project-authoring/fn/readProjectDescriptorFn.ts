import type { Project } from "~/project-authoring/type/Project";
import type { ProjectDescriptor } from "~/project-authoring/schema/ProjectDescriptorSchema";

/** A detached catalog summary excludes authored config, Notes and resource bodies. */
export const readProjectDescriptorFn = (project: Project): ProjectDescriptor => ({
	projectId: project.projectId,
	title: project.title,
	version: {
		...project.version,
	},
	createdAtMs: project.createdAtMs,
	updatedAtMs: project.updatedAtMs,
});
