import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { Effect } from "effect";
import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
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
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const games = yield* GameBackend;
				return yield* games.importFx(data.root);
			}),
			{
				settle: true,
			},
		),
	);
