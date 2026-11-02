import { Context, type Effect } from "effect";

/** Tutorial acknowledgement belongs to the player's preferences, independently of any Serapack save. */
export interface GameOnboardingPreferences {
	readonly readFx: Effect.Effect<boolean, unknown>;
	readonly writeFx: (seen: boolean) => Effect.Effect<void, unknown>;
	/** Explicit player writes supersede an automatic acknowledgement admitted earlier. */
	readonly readWriteRevisionFn: () => number;
	readonly acknowledgeIfUnchangedFx: (writeRevision: number) => Effect.Effect<void, unknown>;
}
export const GameOnboardingPreferences = Context.Service<GameOnboardingPreferences>(
	"GameOnboardingPreferences",
);
