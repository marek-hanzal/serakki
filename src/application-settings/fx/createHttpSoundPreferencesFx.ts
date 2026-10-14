import { Effect, Semaphore } from "effect";
import { hc, parseResponse } from "hono/client";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { PreferenceApi } from "~/application-backend/http/PreferenceApi";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";

/** One client serializes admitted sound writes until the backend settles them. */
export const createHttpSoundPreferencesFx = Effect.fn("createHttpSoundPreferencesFx")(
	(connection: BackendConnection) =>
		Effect.gen(function* () {
			const writes = yield* Semaphore.make(1);
			const client = hc<typeof PreferenceApi>(connection.baseUrl, {
				fetch: connection.fetchFn,
			});
			return {
				readFx: connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: () => parseResponse(client.preferences.sound.read.$post()),
							catch: (cause) => cause,
						}),
					),
				),
				writeVolumeFx: (channel, volume) =>
					connection.readyFx.pipe(
						Effect.andThen(
							writes.withPermits(1)(
								Effect.uninterruptible(
									Effect.tryPromise({
										try: async () => {
											await parseResponse(
												client.preferences.sound.write.$post({
													json: {
														channel,
														volume,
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
			} satisfies SoundPreferences;
		}),
);
