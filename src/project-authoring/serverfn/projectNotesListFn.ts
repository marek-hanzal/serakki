import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

export const projectNotesListFn = createServerFn({
	method: "POST",
})
	.validator(ProjectDataIdSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectDataBackend;
				const { projectId } = data;
				return yield* executeEditorProjectRepositoryFx(
					"list-notes",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(projectId),
					(repo, id) => repo.listNotesFx(id),
				);
			}),
			{
				settle: false,
			},
		),
	);
