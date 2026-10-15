import { Effect, Semaphore } from "effect";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

/** Provides one serialized callback sound host to command scenarios. */
export const createTestSoundPreferencesFx = Effect.fn("createTestSoundPreferencesFx")(
	(
		getApiFn: () => {
			readFn: () => Promise<
				import("~/application-settings/type/SoundSettings").SoundSettings
			>;
			writeFn: (
				channel: import("~/application-settings/schema/SoundChannelSchema").SoundChannelSchema.Type,
				volume: number,
			) => Promise<void>;
		},
	) =>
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
