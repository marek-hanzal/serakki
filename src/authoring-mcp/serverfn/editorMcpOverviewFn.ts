import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { EditorMcpBackend } from "~/authoring-mcp/service/EditorMcpBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

export const editorMcpOverviewFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const mcpBackend = yield* EditorMcpBackend;
				return yield* mcpBackend.ownership.readOverviewFx;
			}),
			{
				events: true,
				settle: false,
			},
		),
	);
