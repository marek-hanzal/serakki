import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { z } from "zod";
import { executeStudioProjectRepositoryFx } from "~/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

const refreshSchema = ProjectDataIdSchema.extend({
	allowProjectIdChange: z.boolean(),
});

export const projectRefreshFn = createServerFn({
	method: "POST",
})
	.validator(refreshSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectDataBackend;
				const request = data;
				return yield* executeStudioProjectRepositoryFx(
					"refresh-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						repo.refreshProjectFx(props.projectId, props).pipe(
							Effect.map(({ project, token }) => ({
								project: serializeProjectFn(project),
								token,
							})),
						),
				);
			}),
			{
				settle: true,
			},
		),
	);
