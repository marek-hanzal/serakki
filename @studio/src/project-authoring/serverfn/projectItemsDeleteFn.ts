import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { ProjectDataRevisionSchema } from "~studio/project-authoring/schema/ProjectDataRevisionSchema";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { createServerFn } from "@tanstack/react-start";
import { StudioRequest } from "~studio/client/service/StudioRequest";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

const deleteItemSchema = ProjectDataIdSchema.extend({
	expectedRevision: ProjectDataRevisionSchema,
	itemUid: IdSchema,
	force: z.boolean(),
});

export const projectItemsDeleteFn = createServerFn({
	method: "POST",
})
	.validator(deleteItemSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backendRequest = yield* StudioRequest;
				const backend = yield* ProjectBackend;
				const request = data;
				const result = yield* executeStudioProjectRepositoryFx(
					"delete-item",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.deleteItemFx(props).pipe(Effect.map(serializeProjectFn)),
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
