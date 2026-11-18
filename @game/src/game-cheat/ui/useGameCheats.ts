import { Equal } from "effect";
import { useCallback } from "react";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { useGameStatusSelector } from "~/game-presentation/ui/useGameStatusSelector";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/** Subscribes to saved cheat history/options and projected live host permission for one Game. */
export const useGameCheats = (game: PlayableGame) => {
	const selectorFn = useCallback((status: GameWorkerProtocolSchema.Session) => status.cheats, []);
	return useGameStatusSelector(game, selectorFn, Equal.equals);
};
