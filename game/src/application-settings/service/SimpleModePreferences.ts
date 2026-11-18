import { Context, type Effect } from "effect";

/** Global player assistance for current and future installed games, independent of saves. */
export interface SimpleModePreferences {
	readonly readFx: Effect.Effect<boolean, unknown>;
	readonly writeFx: (enabled: boolean) => Effect.Effect<void, unknown>;
}

export const SimpleModePreferences =
	Context.Service<SimpleModePreferences>("SimpleModePreferences");
