import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runApplicationBackendFn } from "~/application-backend/runtime/runApplicationBackendFn";
export const gamesListFn = createServerFn({
	method: "POST",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				return yield* games.listFx;
			}),
			{
				settle: false,
			},
		),
	);
