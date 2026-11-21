import { localApplicationMiddleware } from "~studio/server/middleware/localApplicationMiddleware";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";
import { readMcpRequestClientFx } from "~studio/authoring-mcp/fx/readMcpRequestClientFx";
import { McpProjectContextSchema } from "~studio/authoring-mcp/schema/McpProjectContextSchema";

export const studioMcpContextClearFn = createServerFn({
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
				const { client, mcpBackend } = yield* readMcpRequestClientFx;
				yield* Effect.sync(() => mcpBackend.clearContextFn(client, data.projectId));
				return null;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
