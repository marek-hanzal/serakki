import { createContext, type PropsWithChildren, useContext } from "react";

import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { useGameMenuController } from "~/game-menu/ui/useGameMenuController";

/** Game-only menu state. It exists only while the active game shell is mounted. */
const GameMenuContext = createContext<GameMenuControl | undefined>(undefined);

/** Reads the active game menu control from the game-shell boundary. */
export const useGameMenuControl = () => {
	const control = useContext(GameMenuContext);
	if (control === undefined) {
		throw new Error("Game menu control is unavailable outside its provider.");
	}
	return control;
};

interface GameMenuProviderProps extends useGameMenuController.Props {}

export const GameMenuProvider = ({
	children,
	keyboardEnabled,
}: PropsWithChildren<GameMenuProviderProps>) => {
	const { control } = useGameMenuController({
		keyboardEnabled,
	});
	return <GameMenuContext.Provider value={control}>{children}</GameMenuContext.Provider>;
};
