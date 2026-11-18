import { useContext } from "react";
import { PackageGameEngineContext } from "~/game-presentation/context/PackageGameEngineContext";

/** Narrows the shared playable capability at installed-package-only route boundaries. */
export const usePackageGameEngine = () => {
	const game = useContext(PackageGameEngineContext);
	if (game === undefined) {
		throw new Error("Installed-package Game Engine is unavailable in this gameplay owner.");
	}
	return game;
};
