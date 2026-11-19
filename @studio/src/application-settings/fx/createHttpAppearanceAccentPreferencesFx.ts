import { preferencesAccentReadFn } from "~studio/application-backend/serverfn/preferencesAccentReadFn";
import { Effect } from "effect";
import { type BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { type AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { AppearanceAccentError } from "~/application-settings/error/AppearanceAccentError";
export const createHttpAppearanceAccentPreferencesFx = Effect.fn(
	"createHttpAppearanceAccentPreferencesFx",
)((connection: BackendConnection) => {
	return Effect.succeed({
		readFx: connection.readyFx.pipe(
			Effect.andThen(
				Effect.tryPromise({
					try: (signal) =>
						preferencesAccentReadFn({
							fetch: connection.fetchFn,
							signal,
						}),
					catch: (cause) => cause,
				}),
			),
			Effect.mapError(
				(cause) =>
					new AppearanceAccentError({
						operation: "read",
						cause,
					}),
			),
		),
	} satisfies AppearanceAccentPreferences);
});
