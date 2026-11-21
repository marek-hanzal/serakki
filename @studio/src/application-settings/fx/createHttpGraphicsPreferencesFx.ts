import { Effect, Semaphore } from "effect";
import type { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import type { GraphicsPreferences } from "~studio/application-settings/service/GraphicsPreferences";
import { preferencesGraphicsReadFn } from "~studio/application-backend/serverfn/preferencesGraphicsReadFn";
import { preferencesGraphicsWriteFn } from "~studio/application-backend/serverfn/preferencesGraphicsWriteFn";

export const createHttpGraphicsPreferencesFx = Effect.fn("createHttpGraphicsPreferencesFx")(
	function* (connection: BackendConnection) {
		const requests = yield* Semaphore.make(1);
		return {
			readFx: requests.withPermits(1)(
				connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: (signal) =>
								preferencesGraphicsReadFn({
									fetch: connection.fetchFn,
									signal,
								}),
							catch: (cause) => cause,
						}),
					),
				),
			),
			writeFx: (setting, enabled) =>
				requests.withPermits(1)(
					connection.readyFx.pipe(
						Effect.andThen(
							Effect.tryPromise({
								try: async () => {
									await preferencesGraphicsWriteFn({
										data: {
											setting,
											enabled,
										},
										fetch: connection.fetchFn,
									});
								},
								catch: (cause) => cause,
							}),
						),
						Effect.uninterruptible,
					),
				),
		} satisfies GraphicsPreferences;
	},
);
