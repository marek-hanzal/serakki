import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { ProjectDataRevisionSchema } from "~/project-authoring/schema/ProjectDataRevisionSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

const configSchema = ProjectDataIdSchema.extend({
	expectedRevision: ProjectDataRevisionSchema,
	config: GameConfigSchema,
});

export const projectConfigFn = createServerFn({
	method: "POST",
})
	.validator(configSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectDataBackend;
				const request = data;
				const result = yield* executeStudioProjectRepositoryFx(
					"replace-config",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.replaceConfigFx(props).pipe(Effect.map(serializeProjectFn)),
				);
				if (result.type === "success") {
					backend.notifyProjectChangedFn(
						request.projectId,
						backendRequest.clientId,
						backendRequest.clientGeneration,
					);
					if (result.value.projectId !== request.projectId)
						backend.notifyProjectChangedFn(
							result.value.projectId,
							backendRequest.clientId,
							backendRequest.clientGeneration,
						);
				}
				return result;
			}),
			{
				settle: true,
			},
		),
	);
