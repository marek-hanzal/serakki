import { Context, type Effect } from "effect";

export interface CheatAvailabilityPreferences {
	readonly readFx: Effect.Effect<boolean, unknown>;
	readonly writeFx: (available: boolean) => Effect.Effect<void, unknown>;
}

export const CheatAvailabilityPreferences = Context.Service<CheatAvailabilityPreferences>(
	"CheatAvailabilityPreferences",
);
