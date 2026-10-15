import type { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

export interface SoundSettings {
	readonly master: SoundVolumeSchema.Type;
	readonly music: SoundVolumeSchema.Type;
	readonly sfx: SoundVolumeSchema.Type;
}

export const defaultSoundSettings = {
	master: 100,
	music: 10,
	sfx: 5,
} satisfies SoundSettings;
