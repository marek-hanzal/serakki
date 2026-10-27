import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { preferencesTutorialReadFn } from "~/application-backend/serverfn/preferencesTutorialReadFn";
import { preferencesTutorialMarkSeenFn } from "~/application-backend/serverfn/preferencesTutorialMarkSeenFn";

export const createHttpGameOnboardingPreferencesFx = Effect.fn(
	"createHttpGameOnboardingPreferencesFx",
)((connection: BackendConnection) =>
	Effect.succeed({
		readFx: connection.readyFx.pipe(
			Effect.andThen(
				Effect.tryPromise({
					try: (signal) =>
						preferencesTutorialReadFn({
							fetch: connection.fetchFn,
							signal,
						}),
					catch: (cause) => cause,
				}),
			),
		),
		markSeenFx: connection.readyFx.pipe(
			Effect.andThen(
				Effect.tryPromise({
					try: async () => {
						await preferencesTutorialMarkSeenFn({
							fetch: connection.fetchFn,
						});
					},
					catch: (cause) => cause,
				}),
			),
		),
	} satisfies GameOnboardingPreferences),
);
