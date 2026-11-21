import type { SoundSettings } from "~/settings/type/SoundSettings";

export const defaultSoundSettings = {
	master: 100,
	music: 10,
	sfx: 5,
} satisfies SoundSettings;
