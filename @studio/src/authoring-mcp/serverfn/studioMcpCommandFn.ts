import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { StudioMcpBackend } from "~studio/authoring-mcp/service/StudioMcpBackend";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { StudioMcpCommandSchema } from "~studio/authoring-mcp/schema/StudioMcpCommandSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";

export const studioMcpCommandFn = createServerFn({
	method: "POST",
})
	.validator(StudioMcpCommandSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const mcpBackend = yield* StudioMcpBackend;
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
