import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";
import { StudioRequest } from "~studio/client/service/StudioRequest";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";

export const projectResourcesOptimizeFn = createServerFn({
	method: "POST",
})
	.validator(
		ProjectDataIdSchema.extend({
			resourceUid: IdSchema,
			expectedVersion: z.string().min(1),
		}),
	)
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
