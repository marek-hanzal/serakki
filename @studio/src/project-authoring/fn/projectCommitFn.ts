import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import { cloneProjectFn } from "~studio/project-authoring/fn/cloneProjectFn";

/** Config and prepared resource metadata share one detached commit; bodies stay repository-owned. */
export const projectCommitFn = (
	project: ProjectPayloadSchema.Type,
	previousRevision: number,
): ProjectCommitPayloadSchema.Type => ({
	...cloneProjectFn(project),
	previousRevision,
});
