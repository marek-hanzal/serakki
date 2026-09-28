import type { Project } from "../type/Project";

/** Detaches the valid repository projection before handing it to a caller. */
export const cloneProjectFn = (project: Project): Project => ({
	...project,
	config: structuredClone(project.config),
	version: {
		...project.version,
	},
	resources: project.resources.map((resource) => ({
		...resource,
	})),
});
