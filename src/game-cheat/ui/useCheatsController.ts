import type { Effect } from "effect";
import { useCallback, useEffect, useRef } from "react";

import { useCheatAvailability } from "~/application-settings/ui/useCheatAvailability";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

export namespace useCheatsController {
	export interface Props {
		readonly game: PlayableGame;
		readonly returnToBoardFx: (replace: boolean) => Effect.Effect<void, unknown>;
	}

	export interface Output {
		readonly available: boolean;
		readonly model: useCheatsModel.Model;
		readonly onBackFn: () => void;
	}
}

/** Settles exact-Game Cheat commands before admitting a host's revocation exit. */
export const useCheatsController = ({
	game,
	returnToBoardFx,
}: useCheatsController.Props): useCheatsController.Output => {
	const model = useCheatsModel(game);
	const { available } = useCheatAvailability();
	const unavailableExitGameRef = useRef<PlayableGame | undefined>(undefined);
	const requestExitFn = useCallback(
		(replace: boolean) => model.requestExitFn(returnToBoardFx(replace)),
		[
			model.requestExitFn,
			returnToBoardFx,
		],
	);
	useEffect(() => {
		if (available) {
			unavailableExitGameRef.current = undefined;
			return;
		}
		if (model.blocked || unavailableExitGameRef.current === game) return;
		unavailableExitGameRef.current = game;
		requestExitFn(true);
	}, [
		available,
		game,
		model.blocked,
		requestExitFn,
	]);
	const onBackFn = useCallback(
		() => requestExitFn(false),
		[
			requestExitFn,
		],
	);
	return {
		available,
		model,
		onBackFn,
	};
};
