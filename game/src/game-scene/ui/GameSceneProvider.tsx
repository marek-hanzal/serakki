import type { PropsWithChildren } from "react";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useGameSceneCapabilities } from "~/game-scene/ui/useGameSceneCapabilities";
import { GameSceneRuntimeContext } from "~/game-scene/context/GameSceneRuntimeContext";

export const GameSceneProvider = createClientOnlyFn(({ children }: PropsWithChildren) => {
	const capabilities = useGameSceneCapabilities();
	return (
		<GameSceneRuntimeContext.Provider value={capabilities}>
			{children}
		</GameSceneRuntimeContext.Provider>
	);
});
