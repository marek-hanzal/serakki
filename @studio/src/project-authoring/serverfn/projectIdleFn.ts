import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";

export const projectIdleFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.validator(ProjectDataIdSchema.partial())
	.handler(({ context, data }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const backend = yield* ProjectBackend;
				return yield* backend.awaitIdleFx(data.projectId).pipe(
					Effect.match({
						onFailure: (error) => ({
							type: "failure" as const,
							error: {
								operation: error.operation,
								message: error.message,
							},
						}),
						onSuccess: () => ({
							type: "success" as const,
							value: null,
						}),
					}),
				);
			}),
			{
				settle: false,
			},
		),
	);
