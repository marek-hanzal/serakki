import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";
import { cloneProjectFn } from "~/project-authoring/fn/cloneProjectFn";

/** Config and prepared resource metadata share one detached commit; bodies stay repository-owned. */
export const projectCommitFn = (
	project: ProjectPayloadSchema.Type,
	previousRevision: number,
): ProjectCommitPayloadSchema.Type => ({
	...cloneProjectFn(project),
	previousRevision,
});
