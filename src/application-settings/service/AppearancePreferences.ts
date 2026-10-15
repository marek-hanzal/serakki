import { Context } from "effect";
import type { Effect } from "effect";
import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";

/** Backend accent persistence; renderer accent admission retains its distinct read-only error contract. */
export interface AppearancePreferences {
	readonly readAccentFx: Effect.Effect<AppearanceAccentSchema.Type, PreferenceError, never>;
	readonly writeAccentFx: (
		accent: AppearanceAccentSchema.Type,
	) => Effect.Effect<void, PreferenceError, never>;
}

export const AppearancePreferences =
	Context.Service<AppearancePreferences>("AppearancePreferences");
