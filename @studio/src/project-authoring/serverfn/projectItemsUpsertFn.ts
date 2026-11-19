import { z } from "zod";
import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { ProjectDataRevisionSchema } from "~studio/project-authoring/schema/ProjectDataRevisionSchema";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~studio/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";

const itemSchema = ProjectDataIdSchema.extend({
	expectedRevision: ProjectDataRevisionSchema.optional(),
	createOnly: z.boolean().optional(),
	item: ItemSchema,
});

export const projectItemsUpsertFn = createServerFn({
	method: "POST",
})
	.validator(itemSchema)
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
					"upsert-item",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.upsertItemFx(props).pipe(Effect.map(serializeProjectFn)),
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
