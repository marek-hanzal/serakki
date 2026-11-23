import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { Effect } from "effect";
import { z } from "zod";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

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
			executeStudioProjectRepositoryFx("refresh-project", (repo) =>
				repo.refreshProjectFx(data.projectId, data).pipe(
					Effect.map(({ project, token }) => ({
						project: serializeProjectFn(project),
						token,
					})),
				),
			),
			{
				settle: true,
			},
		),
	);
