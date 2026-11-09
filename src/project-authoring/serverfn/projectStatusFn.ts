import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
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
				const ownership = (yield* ProjectBackend).ownership;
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
