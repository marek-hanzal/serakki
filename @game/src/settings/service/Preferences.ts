import { Context, type Effect } from "effect";
import type { PreferencesSchema } from "~/settings/schema/PreferencesSchema";
import type { PreferencesPatchSchema } from "~/settings/schema/PreferencesPatchSchema";

/** The renderer's one admission order over the host-owned player preferences snapshot. */
export interface Preferences {
	readonly readFx: Effect.Effect<PreferencesSchema.Type, unknown>;
	readonly updateFx: (patch: PreferencesPatchSchema.Type) => Effect.Effect<void, unknown>;
	/** Explicit tutorial writes supersede an automatic acknowledgement admitted earlier. */
	readonly readTutorialWriteRevisionFn: () => number;
	readonly acknowledgeTutorialIfUnchangedFx: (
		writeRevision: number,
	) => Effect.Effect<void, unknown>;
}

export const Preferences = Context.Service<Preferences>("Preferences");
