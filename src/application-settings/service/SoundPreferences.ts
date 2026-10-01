import { Context, type Effect } from "effect";
import type { SoundChannel, SoundSettings } from "~electron/contract/sound/SoundSettings";
import type { SoundVolumeSchema } from "~electron/contract/sound/SoundVolumeSchema";

export interface SoundPreferences {
	readonly readFx: Effect.Effect<SoundSettings, unknown>;
	readonly writeVolumeFx: (
		channel: SoundChannel,
		volume: SoundVolumeSchema.Type,
	) => Effect.Effect<void, unknown>;
}

export const SoundPreferences = Context.Service<SoundPreferences>("SoundPreferences");
