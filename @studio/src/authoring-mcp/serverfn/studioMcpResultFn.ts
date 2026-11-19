import { localApplicationMiddleware } from "~studio/application-backend/middleware/localApplicationMiddleware";
import { Effect } from "effect";
import { z } from "zod";
import { StudioMcpResultSchema } from "~studio/authoring-mcp/schema/StudioMcpResultSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
import { readMcpRequestClientFx } from "~studio/authoring-mcp/fx/readMcpRequestClientFx";

export const studioMcpResultFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				id: OpaqueIdSchema,
				result: StudioMcpResultSchema.optional(),
			})
			.strict(),
	)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const { client, mcpBackend } = yield* readMcpRequestClientFx;
				yield* Effect.sync(() => mcpBackend.bridge.respondFn(client, data));
				return null;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
