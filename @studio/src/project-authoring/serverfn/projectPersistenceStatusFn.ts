import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

export const projectPersistenceStatusFn = createServerFn({
	method: "POST",
})
	.validator(ProjectDataIdSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			executeStudioProjectRepositoryFx(
				"read-persistence-status",
				(repo) => repo.readPersistenceStatusFx?.(data.projectId) ?? Effect.succeed(null),
			),
			{
				settle: false,
			},
		),
	);
