import type { Effect } from "effect";
import type { LastPackageIdSchema } from "~/installed-game/schema/LastPackageIdSchema";
import type { PreferenceError } from "~/application-settings/error/PreferenceError";

/** Backend persistence of the last selected package, independent of any live Game session. */
export interface LauncherPreferences {
	readonly readLastPackageIdFx: Effect.Effect<
		LastPackageIdSchema.Type | null,
		PreferenceError,
		never
	>;
	readonly writeLastPackageIdFx: (
		packageId: LastPackageIdSchema.Type,
	) => Effect.Effect<void, PreferenceError, never>;
}
