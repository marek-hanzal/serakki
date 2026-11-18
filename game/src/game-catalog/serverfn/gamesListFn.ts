import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
export const gamesListFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				return yield* games.listFx;
			}),
			{
				settle: false,
			},
		),
	);
