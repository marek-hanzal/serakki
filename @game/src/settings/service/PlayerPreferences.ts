import { Context, type Effect } from "effect";
import type { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import type { Preferences } from "~/settings/service/Preferences";
import type { PreferencesPatch } from "~/settings/type/PreferencesPatch";

/** Game's renderer admission over its player preferences snapshot; the same client serves the shared core. */
export interface PlayerPreferences extends Preferences {
	readonly readFx: Effect.Effect<PlayerPreferencesSchema.Type, unknown>;
	readonly updateFx: (
		patch: PreferencesPatch<PlayerPreferencesSchema.Type>,
	) => Effect.Effect<void, unknown>;
	/** Explicit tutorial writes supersede an automatic acknowledgement admitted earlier. */
	readonly readTutorialWriteRevisionFn: () => number;
	readonly acknowledgeTutorialIfUnchangedFx: (
		writeRevision: number,
	) => Effect.Effect<void, unknown>;
}

export const PlayerPreferences = Context.Service<PlayerPreferences>("PlayerPreferences");
