import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { GameIdentitySchema } from "~/game-catalog/schema/GameIdentitySchema";
export const gamesRemoveFn = createServerFn({
	method: "POST",
})
	.validator(GameIdentitySchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				yield* games.removeFx(data.packageId);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
