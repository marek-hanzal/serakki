import { Context } from "effect";
import type { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";

/** Backend persistence of the last selected package, independent of any live Game session. */
export interface LauncherPreferences {
	readonly readLastPackageIdFx: Effect.Effect<IdSchema.Type | null, PreferenceError, never>;
	readonly writeLastPackageIdFx: (
		packageId: IdSchema.Type,
	) => Effect.Effect<void, PreferenceError, never>;
}

export const LauncherPreferences = Context.Service<LauncherPreferences>("LauncherPreferences");
