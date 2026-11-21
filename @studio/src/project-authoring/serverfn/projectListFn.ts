import { localApplicationMiddleware } from "~studio/server/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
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
			Effect.gen(function* () {
				const backend = yield* ProjectBackend;
				return yield* executeStudioProjectRepositoryFx(
					"list-projects",
					backend.ownership,
					backend.diagnostics,
					Effect.void,
					(repo) => repo.listProjectsFx,
				);
			}),
			{
				settle: false,
			},
		),
	);
