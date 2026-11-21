import { useAtom } from "@effect/atom-react";
import { type Effect, Equal } from "effect";
import { useCallback, useMemo } from "react";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { useGameSelector } from "~/game-presentation/ui/useGameSelector";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { updateGameCheatsAtom } from "~/game-cheat/atom/updateGameCheatsAtom";

export namespace useCheatsModel {
	export interface View {
		readonly blocked: boolean;
		readonly enabled: boolean;
		readonly speedUpGameplay: boolean;
		readonly status: updateGameCheatsAtom.State;
		readonly setSpeedUpGameplayFn: (enabled: boolean) => void;
	}
	export interface Model extends View {
		readonly requestControlFn: (runFx: Effect.Effect<void, unknown, never>) => void;
	}
}

const readCheatsFn = (status: GameWorkerProtocolSchema.Session) => status.cheats;

/** Owns the one exact-Game Cheat command state shared by the Cheat card and Studio Board controls. */
export const useCheatsModel = (game: PlayableGame): useCheatsModel.Model => {
	// Saved cheat history/options and projected live host permission for this exact Game.
	const cheats = useGameSelector(
		game.subscribeStatusFn,
		game.getStatusFn,
		readCheatsFn,
		Equal.equals,
	);
	const commandAtom = updateGameCheatsAtom(game);
	const [commandState, runCommandFn] = useAtom(commandAtom);
	const requestControlFn = useCallback(
		(runFx: Effect.Effect<void, unknown, never>) => {
			runCommandFn({
				action: "control",
				runFx,
			});
		},
		[
			runCommandFn,
		],
	);
	const setSpeedUpGameplayFn = useCallback(
		(enabled: boolean) => {
			runCommandFn({
				action: "speed-up-gameplay",
				enabled,
			});
		},
		[
			runCommandFn,
		],
	);
	return useMemo(
		() => ({
			blocked: commandState.kind === "pending",
			enabled: cheats.enabled,
			speedUpGameplay: cheats.speedUpGameplay,
			status: commandState,
			requestControlFn,
			setSpeedUpGameplayFn,
		}),
		[
			cheats.enabled,
			cheats.speedUpGameplay,
			commandState,
			requestControlFn,
			setSpeedUpGameplayFn,
		],
	);
};
