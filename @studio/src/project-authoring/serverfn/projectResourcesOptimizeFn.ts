import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
import { BackendRequest } from "~studio/application-backend/service/BackendRequest";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { ProjectDataResourceOptimizationSchema } from "~studio/project-authoring/schema/ProjectDataResourceOptimizationSchema";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";

export const projectResourcesOptimizeFn = createServerFn({
	method: "POST",
})
	.validator(ProjectDataResourceOptimizationSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectBackend;
				const result = yield* executeStudioProjectRepositoryFx(
					"optimize-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(data),
					(repo, props) =>
						(
							repo.optimizeResourceFx?.(props) ??
							Effect.fail(
								new ProjectRepositoryError({
									operation: "optimize-resource",
									message: "Image optimization is unavailable in this Studio.",
								}),
							)
						).pipe(Effect.map(serializeProjectFn)),
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						data.projectId,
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
