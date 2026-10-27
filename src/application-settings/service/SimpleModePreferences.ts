import { Context, type Effect } from "effect";

/** User default for newly started installed games; exact saves retain their own mode. */
export interface SimpleModePreferences {
	readonly readFx: Effect.Effect<boolean, unknown>;
	readonly writeFx: (enabled: boolean) => Effect.Effect<void, unknown>;
}

export const SimpleModePreferences =
	Context.Service<SimpleModePreferences>("SimpleModePreferences");
