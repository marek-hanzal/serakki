import { Effect } from "effect";
import { hc, parseResponse } from "hono/client";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { PreferenceApi } from "~/application-backend/http/PreferenceApi";
import type { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { AppearanceAccentError } from "~/application-settings/error/AppearanceAccentError";

export const createHttpAppearanceAccentPreferencesFx = Effect.fn(
	"createHttpAppearanceAccentPreferencesFx",
)((connection: BackendConnection) => {
	const client = hc<typeof PreferenceApi>(connection.baseUrl, {
		fetch: connection.fetchFn,
	});
	return Effect.succeed({
		readFx: connection.readyFx.pipe(
			Effect.andThen(
				Effect.tryPromise({
					try: () => parseResponse(client.preferences.accent.read.$post()),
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
