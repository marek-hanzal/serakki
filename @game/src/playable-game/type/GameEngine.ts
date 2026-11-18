import type { GamePresentation } from "~/playable-game/type/GamePresentation";
import type { CriticalGameLifecycleOperation } from "~/playable-game/type/CriticalGameLifecycleOperation";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

/** Live presentation binds one remote game's projections and its exact fail-stop boundary. */
export type GameEngine<GameType extends PlayableGame = PlayableGame> = GameType & {
	readonly presentation: GamePresentation;
	readonly reportCriticalFailureFn: (
		operation: Extract<CriticalGameLifecycleOperation, "game-presentation" | "game-runtime">,
		cause: unknown,
	) => void;
};
