import { ProjectDataResourceSchema } from "~studio/project-authoring/schema/ProjectDataResourceSchema";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectResourceMetadataReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceMetadataReplacementSchema";
import { createServerFn } from "@tanstack/react-start";
import { StudioRequest } from "~studio/client/service/StudioRequest";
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
				const backendRequest = yield* StudioRequest;
				const backend = yield* ProjectBackend;
				const result = yield* executeStudioProjectRepositoryFx("replace-resource", (repo) =>
					repo.replaceResourceFx(data).pipe(Effect.map(serializeProjectFn)),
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
