import { localApplicationMiddleware } from "~/server/middleware/localApplicationMiddleware";
import { Effect } from "effect";
import { z } from "zod";
import { StudioCommandResultSchema } from "~studio/studio-command/schema/StudioCommandResultSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~studio/server/runtime/runLocalBackendFn";
import { StudioRequest } from "~studio/client/service/StudioRequest";
import { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";

export const studioCommandResultFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				id: OpaqueIdSchema,
				result: StudioCommandResultSchema.optional(),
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
				const { client } = yield* StudioRequest;
				if (client === undefined)
					return yield* Effect.fail(
						new Error("The local event channel is disconnected."),
					);
				const { commandBridge } = yield* StudioLocalBackend;
				yield* Effect.sync(() => commandBridge.respondFn(client, data));
				return null;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
