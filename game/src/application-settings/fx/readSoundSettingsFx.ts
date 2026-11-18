import { Effect } from "effect";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";

/** Reads the validated application sound mix from the selected host. */
export const readSoundSettingsFx = Effect.fn("readSoundSettingsFx")(() =>
	SoundPreferences.pipe(Effect.flatMap((preferences) => preferences.readFx)),
);
