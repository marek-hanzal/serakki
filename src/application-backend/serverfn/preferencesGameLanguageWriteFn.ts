import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";

export const preferencesGameLanguageWriteFn = createServerFn({
	method: "POST",
})
	.validator(GameLanguageSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				yield* (yield* GameLanguagePreferences).writeFx(data);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
