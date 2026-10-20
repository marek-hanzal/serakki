import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { z } from "zod";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

export const projectDismissFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				root: z.string().min(1),
			})
			.strict(),
	)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectBackend;
				const request = data;
				return yield* executeEditorProjectRepositoryFx(
					"dismiss-invalid-project",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) => repo.dismissInvalidProjectFx(props.root).pipe(Effect.as(null)),
				);
			}),
			{
				events: false,
				settle: true,
			},
		),
	);
