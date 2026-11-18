import { Effect, Semaphore } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { preferencesSimpleModeReadFn } from "~/application-backend/serverfn/preferencesSimpleModeReadFn";
import { preferencesSimpleModeWriteFn } from "~/application-backend/serverfn/preferencesSimpleModeWriteFn";

export const createHttpSimpleModePreferencesFx = Effect.fn("createHttpSimpleModePreferencesFx")(
	function* (connection: BackendConnection) {
		const requests = yield* Semaphore.make(1);
		return {
			readFx: requests.withPermits(1)(
				connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: (signal) =>
								preferencesSimpleModeReadFn({
									fetch: connection.fetchFn,
									signal,
								}),
							catch: (cause) => cause,
						}),
					),
				),
			),
			writeFx: (enabled) =>
				requests.withPermits(1)(
					connection.readyFx.pipe(
						Effect.andThen(
							Effect.tryPromise({
								try: async () => {
									await preferencesSimpleModeWriteFn({
										data: enabled,
										fetch: connection.fetchFn,
									});
								},
								catch: (cause) => cause,
							}),
						),
						Effect.uninterruptible,
					),
				),
		} satisfies SimpleModePreferences;
	},
);
