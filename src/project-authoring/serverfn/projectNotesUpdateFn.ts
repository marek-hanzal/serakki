import { ProjectDataDeleteNoteSchema } from "~/project-authoring/schema/ProjectDataDeleteNoteSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { NoteContentSchema } from "~/project-note/schema/NoteContentSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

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
				const backend = yield* ProjectDataBackend;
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
