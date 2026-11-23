import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { z } from "zod";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

const buildSchema = ProjectDataIdSchema.extend({
	reuseCurrent: z.boolean().optional(),
});

export const projectBuildFn = createServerFn({
	method: "POST",
})
	.validator(buildSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			executeStudioProjectRepositoryFx("build-project", (repo) => repo.buildProjectFx(data)),
			{
				events: false,
				settle: true,
			},
		),
	);
