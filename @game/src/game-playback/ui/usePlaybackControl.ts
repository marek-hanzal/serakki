import { useAtom } from "@effect/atom-react";
import type { Effect } from "effect";
import { useCallback, useMemo } from "react";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { useGameSelector } from "~/game-presentation/ui/useGameSelector";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { updatePlaybackControlAtom } from "~/game-playback/atom/updatePlaybackControlAtom";

export namespace usePlaybackControl {
	export interface Output {
		readonly blocked: boolean;
		readonly speedUpGameplay: boolean;
		readonly status: updatePlaybackControlAtom.State;
		readonly setSpeedUpGameplayFn: (enabled: boolean) => void;
		readonly requestControlFn: (runFx: Effect.Effect<void, unknown, never>) => void;
	}
}

const readSpeedUpFn = (status: GameWorkerProtocolSchema.Session) =>
	status.playback.speedMultiplier > 1;

/** Binds one exact Game's serialized playback controls and its temporary Speed up. */
export const usePlaybackControl = (game: PlayableGame): usePlaybackControl.Output => {
	// Temporary Worker playback speed of this exact Game; it is never saved.
	const speedUpGameplay = useGameSelector(game.subscribeStatusFn, game.getStatusFn, readSpeedUpFn);
	const commandAtom = updatePlaybackControlAtom(game);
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
			speedUpGameplay,
			status: commandState,
			requestControlFn,
			setSpeedUpGameplayFn,
		}),
		[
			speedUpGameplay,
			commandState,
			requestControlFn,
			setSpeedUpGameplayFn,
		],
	);
};
