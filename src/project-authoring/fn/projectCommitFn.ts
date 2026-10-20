import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";

/** Detached committed config projection; resource bodies remain owned by the repository. */
export const projectCommitFn = (
	{ resources: _resources, ...project }: ProjectPayloadSchema.Type,
	previousRevision: number,
): ProjectCommitPayloadSchema.Type => ({
	...project,
	version: {
		...project.version,
	},
	config: structuredClone(project.config),
	previousRevision,
});
