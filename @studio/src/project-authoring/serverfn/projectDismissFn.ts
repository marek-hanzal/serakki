import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { Effect } from "effect";
import { z } from "zod";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";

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
			executeStudioProjectRepositoryFx("dismiss-invalid-project", (repo) =>
				repo.dismissInvalidProjectFx(data.root).pipe(Effect.as(null)),
			),
			{
				events: false,
				settle: true,
			},
		),
	);
