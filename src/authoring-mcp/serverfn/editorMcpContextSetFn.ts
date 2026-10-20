import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { readMcpRequestClientFx } from "~/authoring-mcp/fx/readMcpRequestClientFx";
import { McpProjectContextSchema } from "~/authoring-mcp/schema/McpProjectContextSchema";

export const editorMcpContextSetFn = createServerFn({
	method: "POST",
})
	.validator(McpProjectContextSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const { backendRequest, client, mcpBackend } = yield* readMcpRequestClientFx;
				const accepted = yield* Effect.sync(() => {
					if (!backendRequest.isClientActiveFn()) return false;
					mcpBackend.setContextFn(client, data.projectId);
					return true;
				});
				if (!accepted)
					return {
						error: "The backend connection changed. Reread current state before retrying.",
					};
				return null;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
