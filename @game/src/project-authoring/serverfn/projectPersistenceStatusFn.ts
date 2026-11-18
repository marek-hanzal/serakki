import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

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
			Effect.gen(function* () {
				const backend = yield* ProjectBackend;
				return yield* executeStudioProjectRepositoryFx(
					"read-persistence-status",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(data.projectId),
					(repo, projectId) =>
						repo.readPersistenceStatusFx?.(projectId) ?? Effect.succeed(null),
				);
			}),
			{
				settle: false,
			},
		),
	);
