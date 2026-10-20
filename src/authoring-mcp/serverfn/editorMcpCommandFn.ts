import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { EditorMcpBackend } from "~/authoring-mcp/service/EditorMcpBackend";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { EditorMcpCommandSchema } from "~/authoring-mcp/schema/EditorMcpCommandSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";

export const editorMcpCommandFn = createServerFn({
	method: "POST",
})
	.validator(EditorMcpCommandSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const mcpBackend = yield* EditorMcpBackend;
				const owner = mcpBackend.ownership;
				const operation = match(data)
					.with("start-local", () => owner.startLocalFx)
					.with("stop-local", () => owner.stopLocalFx)
					.exhaustive();
				return yield* operation;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
