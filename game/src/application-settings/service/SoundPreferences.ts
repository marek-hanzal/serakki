import { Context, type Effect } from "effect";
import type { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import type { SoundSettings } from "~/application-settings/type/SoundSettings";
import type { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

export interface SoundPreferences {
	readonly readFx: Effect.Effect<SoundSettings, unknown>;
	readonly writeVolumeFx: (
		channel: SoundChannelSchema.Type,
		volume: SoundVolumeSchema.Type,
	) => Effect.Effect<void, unknown>;
}

export const SoundPreferences = Context.Service<SoundPreferences>("SoundPreferences");
