import { Effect, Semaphore } from "effect";
import { hc, parseResponse } from "hono/client";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { PreferenceApi } from "~/application-backend/http/PreferenceApi";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";

/** Preference ordering belongs to this client rather than mounted settings controls. */
export const createHttpCheatAvailabilityPreferencesFx = Effect.fn(
	"createHttpCheatAvailabilityPreferencesFx",
)((connection: BackendConnection) => {
	const client = hc<typeof PreferenceApi>(connection.baseUrl, {
		fetch: connection.fetchFn,
	});
	return Semaphore.make(1).pipe(
		Effect.map(
			(writes) =>
				({
					readFx: connection.readyFx.pipe(
						Effect.andThen(
							Effect.tryPromise({
								try: () => parseResponse(client.preferences.cheats.read.$post()),
								catch: (cause) => cause,
							}),
						),
					),
					writeFx: (available) =>
						connection.readyFx.pipe(
							Effect.andThen(
								writes.withPermits(1)(
									Effect.uninterruptible(
										Effect.tryPromise({
											try: async () => {
												await parseResponse(
													client.preferences.cheats.write.$post({
														json: {
															available,
														},
													}),
												);
											},
											catch: (cause) => cause,
										}),
									),
								),
							),
						),
				}) satisfies CheatAvailabilityPreferences,
		),
	);
});
