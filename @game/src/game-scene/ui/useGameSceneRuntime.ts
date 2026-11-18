import { useContext } from "react";
import { GameSceneRuntimeContext } from "~/game-scene/context/GameSceneRuntimeContext";

/** Reads route-local capabilities shared by otherwise independent Three.js scenes. */
export const useGameSceneRuntime = () => {
	const runtime = useContext(GameSceneRuntimeContext);
	if (runtime === undefined) {
		throw new Error("Game scene runtime is unavailable outside its provider.");
	}
	return runtime;
};
