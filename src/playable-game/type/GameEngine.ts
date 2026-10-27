import type { GamePresentation } from "~/playable-game/type/GamePresentation";
import { type Effect } from "effect";
import { type CriticalGameLifecycleOperation } from "~/playable-game/type/CriticalGameLifecycleOperation";
import type { GameSession } from "~/game-session/type/GameSession";
import { type PlayableGame } from "~/playable-game/type/PlayableGame";
/** Live presentation capability for one loaded game and its exact fail-stop boundary. */
export type GameEngine<GameType extends PlayableGame = PlayableGame> = GameType & {
	readonly presentation: GamePresentation;
	/** Publishes a renderer-side critical failure into this exact resource. */
	readonly reportCriticalFailureFn: (
		operation: Extract<CriticalGameLifecycleOperation, "game-presentation" | "game-runtime">,
		cause: unknown,
	) => void;
	/**
	 * Synchronously runs a query and escalates failure through the resource boundary.
	 * This execution mode is not an authority wall; callers own the query/command choice.
	 */
	readonly readOrThrowFn: <Result, Error, Requirements extends GameSession.Services>(
		effect: Effect.Effect<Result, Error, Requirements>,
	) => Result;
};
