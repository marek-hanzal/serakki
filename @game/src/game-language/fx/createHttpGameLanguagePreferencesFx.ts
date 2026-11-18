import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { preferencesGameLanguageReadFn } from "~/application-backend/serverfn/preferencesGameLanguageReadFn";
import { preferencesGameLanguageWriteFn } from "~/application-backend/serverfn/preferencesGameLanguageWriteFn";

/** Native clients borrow the existing local preferences owner; Settings owns write admission. */
export const createHttpGameLanguagePreferencesFx = Effect.fn("createHttpGameLanguagePreferencesFx")(
	(connection: BackendConnection) =>
		Effect.succeed({
			readFx: connection.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise({
						try: (signal) =>
							preferencesGameLanguageReadFn({
								fetch: connection.fetchFn,
								signal,
							}),
						catch: (cause) => cause,
					}),
				),
			),
			writeFx: (language) =>
				connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: async () => {
								await preferencesGameLanguageWriteFn({
									fetch: connection.fetchFn,
									data: language,
								});
							},
							catch: (cause) => cause,
						}),
					),
				),
		} satisfies GameLanguagePreferences),
);
