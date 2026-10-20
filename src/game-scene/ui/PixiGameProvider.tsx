import type { PropsWithChildren } from "react";
import { createClientOnlyFn } from "@tanstack/react-start";
import { usePixiGameCapabilities } from "~/game-scene/ui/usePixiGameCapabilities";
import { PixiGameRuntimeContext } from "~/game-scene/context/PixiGameRuntimeContext";

export const PixiGameProvider = createClientOnlyFn(({ children }: PropsWithChildren) => {
	const capabilities = usePixiGameCapabilities();
	return (
		<PixiGameRuntimeContext.Provider value={capabilities}>
			{children}
		</PixiGameRuntimeContext.Provider>
	);
});
