import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

export const projectIdleFn = createServerFn({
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
				return yield* backend.awaitIdleFx.pipe(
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
