import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectCreationSchema } from "~/project-authoring/schema/ProjectCreationSchema";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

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
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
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
