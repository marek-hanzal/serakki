import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { createServerFn } from "@tanstack/react-start";
import { runApplicationBackendFn } from "~/application-backend/runtime/runApplicationBackendFn";
import { GameIdentitySchema } from "~/game-catalog/schema/GameIdentitySchema";
export const gamesRemoveFn = createServerFn({
	method: "POST",
})
	.validator(GameIdentitySchema)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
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
