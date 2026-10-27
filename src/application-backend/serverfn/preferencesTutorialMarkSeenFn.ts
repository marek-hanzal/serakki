import { createServerFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { localApplicationMiddleware } from "~/application-backend/middleware/localApplicationMiddleware";
import { runLocalBackendFn } from "~/application-backend/runtime/runLocalBackendFn";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";

export const preferencesTutorialMarkSeenFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				yield* (yield* GameOnboardingPreferences).markSeenFx;
				return null;
			}),
			{
				settle: true,
			},
		),
	);
