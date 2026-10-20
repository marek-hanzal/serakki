import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { runApplicationBackendFn } from "~/application-backend/runtime/runApplicationBackendFn";
export const gamesReleaseFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				sessionIds: IdSchema.array().max(256),
			})
			.strict(),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				const backendRequest = yield* BackendRequest;
				yield* games.releaseResourcesFx(backendRequest.clientId, data.sessionIds);
				return null;
			}),
			{
				settle: true,
				persistence: false,
			},
		),
	);
