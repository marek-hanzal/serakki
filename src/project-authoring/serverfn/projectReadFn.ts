import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

export const projectReadFn = createServerFn({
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
				return yield* executeStudioProjectRepositoryFx(
					"read-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(projectId),
					(repo, id) =>
						repo
							.readProjectFx(id)
							.pipe(
								Effect.map((project) =>
									project === null ? null : serializeProjectFn(project),
								),
							),
				);
			}),
			{
				settle: false,
			},
		),
	);
