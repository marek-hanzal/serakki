import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";

export const studioMcpOverviewFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const mcpBackend = yield* StudioMcpBackend;
				return yield* mcpBackend.ownership.readOverviewFx;
			}),
			{
				events: true,
				settle: false,
			},
		),
	);
