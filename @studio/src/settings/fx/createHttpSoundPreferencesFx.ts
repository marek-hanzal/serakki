import { preferencesSoundWriteFn } from "~studio/settings/serverfn/preferencesSoundWriteFn";
import { preferencesSoundReadFn } from "~studio/settings/serverfn/preferencesSoundReadFn";
import { Effect, Semaphore } from "effect";
import { type BackendConnection } from "~studio/client/service/BackendConnection";
import { type SoundPreferences } from "~studio/settings/service/SoundPreferences";
/** One client serializes admitted sound writes until the backend settles them. */
export const createHttpSoundPreferencesFx = Effect.fn("createHttpSoundPreferencesFx")(
	(connection: BackendConnection) =>
		Effect.gen(function* () {
			const writes = yield* Semaphore.make(1);
			return {
				readFx: connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: (signal) =>
								preferencesSoundReadFn({
									fetch: connection.fetchFn,
									signal,
								}),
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
											await preferencesSoundWriteFn({
												fetch: connection.fetchFn,
												data: {
													channel,
													volume,
												},
											});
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
