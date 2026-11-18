import { useMemo, useSyncExternalStore } from "react";

import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

/** Selects disposable presentation values without subscribing a component to unrelated frame changes. */
export const useGameViewSelector = <Selected>(
	game: Pick<GameWorkerClient, "getViewFn" | "subscribeViewFn">,
	selectorFn: (view: GameWorkerClient.View) => Selected,
	isEqualFn: (left: Selected, right: Selected) => boolean = Object.is,
): Selected => {
	const readFn = useMemo(() => {
		let selected = selectorFn(game.getViewFn());
		return () => {
			const next = selectorFn(game.getViewFn());
			if (!isEqualFn(selected, next)) selected = next;
			return selected;
		};
	}, [
		game,
		selectorFn,
		isEqualFn,
	]);
	return useSyncExternalStore(game.subscribeViewFn, readFn, readFn);
};
