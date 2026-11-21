import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectCreationSchema } from "~studio/project-authoring/schema/ProjectCreationSchema";
import { createServerFn } from "@tanstack/react-start";
import { StudioRequest } from "~studio/client/service/StudioRequest";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

export const projectCreateFn = createServerFn({
	method: "POST",
})
	.validator(ProjectCreationSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backendRequest = yield* StudioRequest;
				const backend = yield* ProjectBackend;
				const result = yield* executeStudioProjectRepositoryFx(
					"create-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(data),
					(repo, request) =>
						repo.createProjectFx(request).pipe(Effect.map(serializeProjectFn)),
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						data.config.meta.id,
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
