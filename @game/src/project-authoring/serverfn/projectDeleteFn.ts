import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

export const projectDeleteFn = createServerFn({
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
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectBackend;
				const { projectId } = data;
				const result = yield* executeStudioProjectRepositoryFx(
					"delete-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(projectId),
					(repo, id) => repo.deleteProjectFx(id).pipe(Effect.as(null)),
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						projectId,
						backendRequest.clientId,
						backendRequest.clientGeneration,
					);
				return result;
			}),
			{
				settle: true,
			},
		),
	);
