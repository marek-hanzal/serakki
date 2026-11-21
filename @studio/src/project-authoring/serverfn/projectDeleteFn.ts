import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { StudioRequest } from "~studio/client/service/StudioRequest";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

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
				const backendRequest = yield* StudioRequest;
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
