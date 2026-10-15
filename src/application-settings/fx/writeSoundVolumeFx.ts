import { Effect } from "effect";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import type { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

/** Persists sound changes through the host's single write admission boundary. */
export const writeSoundVolumeFx = Effect.fn("writeSoundVolumeFx")(
	(channel: SoundChannelSchema.Type, volume: SoundVolumeSchema.Type) =>
		SoundPreferences.pipe(
			Effect.flatMap((preferences) => preferences.writeVolumeFx(channel, volume)),
		),
);
