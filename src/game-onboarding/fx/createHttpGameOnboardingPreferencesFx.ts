import { Effect, Semaphore } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { preferencesTutorialReadFn } from "~/application-backend/serverfn/preferencesTutorialReadFn";
import { preferencesTutorialWriteFn } from "~/application-backend/serverfn/preferencesTutorialWriteFn";

export const createHttpGameOnboardingPreferencesFx = Effect.fn(
	"createHttpGameOnboardingPreferencesFx",
)(function* (connection: BackendConnection) {
	const requests = yield* Semaphore.make(1);
	return {
		readFx: requests.withPermits(1)(
			connection.readyFx.pipe(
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
		),
		writeFx: (seen) =>
			requests.withPermits(1)(
				connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: async () => {
								await preferencesTutorialWriteFn({
									data: seen,
									fetch: connection.fetchFn,
								});
							},
							catch: (cause) => cause,
						}),
					),
					Effect.uninterruptible,
				),
			),
	} satisfies GameOnboardingPreferences;
});
