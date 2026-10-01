import { Effect, Semaphore } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { SoundVolumeSchema } from "~electron/contract/sound/SoundVolumeSchema";

/** One host owns sound-write ordering; preload is resolved only when an operation runs. */
export const createElectronSoundPreferencesFx = Effect.fn("createElectronSoundPreferencesFx")(
	(getApiFn: () => SerakkiElectronApi.Api["sound"]) =>
		Effect.gen(function* () {
			const writes = yield* Semaphore.make(1);
			return {
				readFx: Effect.tryPromise({
					try: async () => {
						const candidate = await getApiFn().readFn();
						return {
							master: SoundVolumeSchema.parse(candidate.master),
							music: SoundVolumeSchema.parse(candidate.music),
							sfx: SoundVolumeSchema.parse(candidate.sfx),
						};
					},
					catch: (cause) => cause,
				}),
				// A queued caller may cancel. Once IPC starts, its settlement retains the permit.
				writeVolumeFx: (channel, volume) =>
					writes.withPermits(1)(
						Effect.uninterruptible(
							Effect.tryPromise({
								try: () => getApiFn().writeFn(channel, volume),
								catch: (cause) => cause,
							}),
						),
					),
			} satisfies SoundPreferences;
		}),
);
