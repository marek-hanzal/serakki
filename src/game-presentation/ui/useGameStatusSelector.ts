import { useMemo, useSyncExternalStore } from "react";

import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/** Session controls remain observable independently of the Board publication stream. */
export const useGameStatusSelector = <Selected>(
	game: Pick<GameWorkerClient, "getStatusFn" | "subscribeStatusFn">,
	selectorFn: (status: GameWorkerProtocolSchema.Session) => Selected,
	isEqualFn: (left: Selected, right: Selected) => boolean = Object.is,
): Selected => {
	const readFn = useMemo(() => {
		let selected = selectorFn(game.getStatusFn());
		return () => {
			const next = selectorFn(game.getStatusFn());
			if (!isEqualFn(selected, next)) selected = next;
			return selected;
		};
	}, [
		game,
		selectorFn,
		isEqualFn,
	]);
	return useSyncExternalStore(game.subscribeStatusFn, readFn, readFn);
};
