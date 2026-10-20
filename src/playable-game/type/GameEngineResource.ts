import { type CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { type CriticalGameLifecycleOperation } from "~/playable-game/type/CriticalGameLifecycleOperation";
import { type GameEngine } from "~/playable-game/type/GameEngine";
import { type PlayableGame } from "~/playable-game/type/PlayableGame";
/** One exact Game plus its first-critical-failure guard. Lifecycle locking belongs to its owner. */
export interface GameEngineResource<GameType extends PlayableGame = PlayableGame> {
	readonly game: GameEngine<GameType>;
	/** Returns the exact first critical failure, or null while this resource is usable. */
	readonly getCriticalFailureFn: () => CriticalGameLifecycleError | null;
	/** Notifies exactly once when this resource first becomes critically unusable. */
	readonly subscribeCriticalFailureFn: (listenerFn: () => void) => () => void;
	/** Throws the first critical ownership failure once this resource can no longer publish gameplay. */
	readonly assertUsableFn: () => void;
	/** Permanently marks this resource unusable and returns the canonical fatal error. */
	readonly markCriticalFailureFn: (
		operation: CriticalGameLifecycleOperation,
		cause: unknown,
	) => CriticalGameLifecycleError;
}
