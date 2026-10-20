import type { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

export interface SoundSettings {
	readonly master: SoundVolumeSchema.Type;
	readonly music: SoundVolumeSchema.Type;
	readonly sfx: SoundVolumeSchema.Type;
}
