import type { PropsWithChildren } from "react";
import { GameMenuContext } from "~/game-menu/context/GameMenuContext";
import { useGameMenuController } from "~/game-menu/ui/useGameMenuController";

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
