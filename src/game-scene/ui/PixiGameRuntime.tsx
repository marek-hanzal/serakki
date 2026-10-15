import { createContext, type PropsWithChildren, useContext } from "react";

import { usePixiGameCapabilities } from "~/game-scene/ui/usePixiGameCapabilities";

const PixiGameRuntimeContext = createContext<usePixiGameCapabilities.Output | undefined>(undefined);

export const PixiGameProvider = ({ children }: PropsWithChildren) => {
	const capabilities = usePixiGameCapabilities();
	return (
		<PixiGameRuntimeContext.Provider value={capabilities}>
			{children}
		</PixiGameRuntimeContext.Provider>
	);
};

/** Reads route-local capabilities shared by otherwise independent Pixi scenes. */
export const usePixiGameRuntime = () => {
	const runtime = useContext(PixiGameRuntimeContext);
	if (runtime === undefined) {
		throw new Error("Pixi Game runtime is unavailable outside its provider.");
	}
	return runtime;
};
