import type { ReactNode } from "react";

import { CheatItemSpawnContext } from "~/game-cheat/context/CheatItemSpawnContext";
import { useCheatItemSpawnController } from "./useCheatItemSpawnController";

interface CheatItemSpawnProviderProps extends useCheatItemSpawnController.Props {
	readonly children?: ReactNode;
}

/** Shares one mounted spawn owner across Game child routes. */
export const CheatItemSpawnProvider = ({ children, game }: CheatItemSpawnProviderProps) => {
	const { control } = useCheatItemSpawnController({
		game,
	});
	return (
		<CheatItemSpawnContext.Provider value={control}>{children}</CheatItemSpawnContext.Provider>
	);
};
