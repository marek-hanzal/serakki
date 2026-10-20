import type { Effect } from "effect";
import type { GameEngine } from "~/playable-game/type/GameEngine";

export interface DemoGame {
	readonly game: GameEngine;
	readonly closeFx: Effect.Effect<void>;
}
