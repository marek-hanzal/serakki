import { useAtom } from "@effect/atom-react";
import type { Effect } from "effect";
import { useCallback, useMemo } from "react";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { useGameCheats } from "~/game-cheat/ui/useGameCheats";
import { updateGameCheatsAtom } from "~/game-cheat/atom/updateGameCheatsAtom";

export namespace useCheatsModel {
	export interface View {
		readonly blocked: boolean;
		readonly enabled: boolean;
		readonly speedUpGameplay: boolean;
		readonly status: updateGameCheatsAtom.State;
		readonly setEnabledFn: (enabled: boolean) => void;
		readonly setSpeedUpGameplayFn: (enabled: boolean) => void;
	}
	export interface Model extends View {
		readonly requestControlFn: (runFx: Effect.Effect<void, unknown, never>) => void;
	}
}

/** Owns the one exact-Game Cheat command state shared by the Cheat card and Studio Board controls. */
export const useCheatsModel = (game: PlayableGame): useCheatsModel.Model => {
	const cheats = useGameCheats(game);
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
	const setEnabledFn = useCallback(
		(enabled: boolean) => {
			runCommandFn({
				action: "cheat-mode",
				enabled,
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
			setEnabledFn,
			setSpeedUpGameplayFn,
		}),
		[
			cheats.enabled,
			cheats.speedUpGameplay,
			commandState,
			requestControlFn,
			setEnabledFn,
			setSpeedUpGameplayFn,
		],
	);
};
