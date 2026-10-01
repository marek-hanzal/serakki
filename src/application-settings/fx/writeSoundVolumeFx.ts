import { Effect } from "effect";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { SoundChannel } from "~electron/contract/sound/SoundSettings";
import type { SoundVolumeSchema } from "~electron/contract/sound/SoundVolumeSchema";

/** Persists sound changes through the host's single write admission boundary. */
export const writeSoundVolumeFx = Effect.fn("writeSoundVolumeFx")(
	(channel: SoundChannel, volume: SoundVolumeSchema.Type) =>
		SoundPreferences.pipe(
			Effect.flatMap((preferences) => preferences.writeVolumeFx(channel, volume)),
		),
);
