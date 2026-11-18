import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";

export const preferencesTutorialWriteFn = createServerFn({
	method: "POST",
})
	.validator(z.boolean())
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				yield* (yield* GameOnboardingPreferences).writeFx(data);
				return null;
			}),
			{
				settle: true,
			},
		),
	);
