import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { runApplicationBackendFn } from "~/application-backend/runtime/runApplicationBackendFn";
/** Renewal re-admits the exact configured directory, without replacing the running game's manifest. */
export const gamesRenewResourcesFn = createServerFn({
	method: "POST",
})
	.validator(
		z.strictObject({
			filename: z.url(),
		}),
	)
	.middleware([
		applicationRequestMiddleware,
	])
	.handler(({ data, context }) =>
		runApplicationBackendFn(
			context.applicationRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				if (games.renewResourceAccessFx === undefined)
					return yield* Effect.fail(new Error("Game media renewal is unavailable."));
				return yield* games.renewResourceAccessFx(data.filename);
			}),
			{
				settle: false,
			},
		),
	);
