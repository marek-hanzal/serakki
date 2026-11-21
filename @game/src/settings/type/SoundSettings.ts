import type { SoundVolumeSchema } from "~/settings/schema/SoundVolumeSchema";

export interface SoundSettings {
	readonly master: SoundVolumeSchema.Type;
	readonly music: SoundVolumeSchema.Type;
	readonly sfx: SoundVolumeSchema.Type;
}
