import type { Project, ProjectCommit } from "~/project-authoring/type/Project";

/** Detached committed config projection; resource bodies remain owned by the repository. */
export const projectCommitFn = (
	{ resources: _resources, ...project }: Project,
	previousRevision: number,
): ProjectCommit => ({
	...project,
	version: {
		...project.version,
	},
	config: structuredClone(project.config),
	previousRevision,
});
