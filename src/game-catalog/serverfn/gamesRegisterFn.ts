import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { runApplicationBackendFn } from "~/application-backend/runtime/runApplicationBackendFn";
export const gamesRegisterFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				root: z.string().min(1),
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
				return yield* games.importFx(data.root);
			}),
			{
				settle: true,
			},
		),
	);
