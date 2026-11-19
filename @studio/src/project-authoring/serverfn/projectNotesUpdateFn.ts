import { ProjectDataDeleteNoteSchema } from "~studio/project-authoring/schema/ProjectDataDeleteNoteSchema";
import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { NoteContentSchema } from "~studio/project-note/schema/NoteContentSchema";
import { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~studio/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";

const updateNoteSchema = ProjectDataDeleteNoteSchema.extend({
	content: NoteContentSchema,
	itemUids: NoteSchema.shape.itemUids.readonly(),
	resourceUids: NoteSchema.shape.resourceUids.readonly(),
});

export const projectNotesUpdateFn = createServerFn({
	method: "POST",
})
	.validator(updateNoteSchema)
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
					"update-note",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.updateNoteFx(props),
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
