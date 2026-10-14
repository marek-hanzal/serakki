import { Context, type Effect } from "effect";
import type { SoundChannel, SoundSettings } from "~/application-settings/type/SoundSettings";
import type { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

export interface SoundPreferences {
	readonly readFx: Effect.Effect<SoundSettings, unknown>;
	readonly writeVolumeFx: (
		channel: SoundChannel,
		volume: SoundVolumeSchema.Type,
	) => Effect.Effect<void, unknown>;
}

export const SoundPreferences = Context.Service<SoundPreferences>("SoundPreferences");
