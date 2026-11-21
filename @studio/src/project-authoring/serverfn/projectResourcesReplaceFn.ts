import { ProjectDataResourceSchema } from "~studio/project-authoring/schema/ProjectDataResourceSchema";
import { localApplicationMiddleware } from "~studio/server/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectResourceMetadataReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceMetadataReplacementSchema";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~studio/client/service/BackendRequest";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

const replaceResourceSchema = ProjectDataResourceSchema.extend({
	resource: ProjectResourceMetadataReplacementSchema,
});

export const projectResourcesReplaceFn = createServerFn({
	method: "POST",
})
	.validator(replaceResourceSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectBackend;
				const request = data;
				const result = yield* executeStudioProjectRepositoryFx(
					"replace-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.replaceResourceFx(props).pipe(Effect.map(serializeProjectFn)),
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
