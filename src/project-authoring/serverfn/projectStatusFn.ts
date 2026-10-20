import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectDataBackend } from "~/project-authoring/service/ProjectDataBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

export const projectStatusFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const ownership = (yield* ProjectDataBackend).ownership;
				return ownership.type === "ready"
					? {
							type: "ready" as const,
						}
					: {
							type: "unavailable" as const,
							message: ownership.message,
						};
			}),
			{
				settle: false,
			},
		),
	);
