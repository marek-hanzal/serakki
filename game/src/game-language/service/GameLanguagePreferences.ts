import { Context, type Effect } from "effect";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";

export interface GameLanguagePreferences {
	readonly readFx: Effect.Effect<GameLanguageSchema.Type, unknown>;
	readonly writeFx: (language: GameLanguageSchema.Type) => Effect.Effect<void, unknown>;
}
export const GameLanguagePreferences =
	Context.Service<GameLanguagePreferences>("GameLanguagePreferences");
