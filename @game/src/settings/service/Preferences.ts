import { Context, type Effect } from "effect";
import type { PreferencesSchema } from "~/settings/schema/PreferencesSchema";
import type { PreferencesPatch } from "~/settings/type/PreferencesPatch";

/** Every desktop renderer's ordered admission over its host-owned preferences; an application's own service extends it. */
export interface Preferences {
	readonly readFx: Effect.Effect<PreferencesSchema.Type, unknown>;
	readonly updateFx: (
		patch: PreferencesPatch<PreferencesSchema.Type>,
	) => Effect.Effect<void, unknown>;
}

export const Preferences = Context.Service<Preferences>("Preferences");
