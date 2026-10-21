import { ProjectDataResourceSchema } from "~/project-authoring/schema/ProjectDataResourceSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

const resourceMetadataSchema = ProjectDataResourceSchema.extend({
	title: ResourceMetadataSchema.shape.title,
});

export const projectResourcesMetadataFn = createServerFn({
	method: "POST",
})
	.validator(resourceMetadataSchema)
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
					"save-resource-metadata",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.saveResourceMetadataFx(props).pipe(Effect.map(serializeProjectFn)),
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						request.projectId,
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
