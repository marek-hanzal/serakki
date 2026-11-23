import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

export const projectListFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			executeStudioProjectRepositoryFx("list-projects", (repo) => repo.listProjectsFx),
			{
				settle: false,
			},
		),
	);
