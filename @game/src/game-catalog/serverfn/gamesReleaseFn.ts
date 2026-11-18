import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
export const gamesReleaseFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				sessionIds: OpaqueIdSchema.array().max(256),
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
				const games = yield* GameBackend;
				const backendRequest = yield* BackendRequest;
				yield* games.releaseResourcesFx(backendRequest.clientId, data.sessionIds);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
