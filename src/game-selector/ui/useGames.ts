import { useAtomValue } from "@effect/atom-react";
import { isMatching } from "ts-pattern";

import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

interface UseGamesResult {
	readonly state: GameDirectoryCatalog.State;
}

/** Reads the one root-owned GameDirectory catalog without creating another cache. */
export const useGames = (): UseGamesResult => {
	const state = useAtomValue(CatalogAtom);
	if (
		isMatching(
			{
				type: "fatal",
			},
			state,
		)
	)
		throw state.cause;

	return {
		state,
	};
};
