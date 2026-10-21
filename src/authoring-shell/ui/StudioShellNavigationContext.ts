import { createContext } from "react";

export namespace StudioShellNavigationContext {
	export interface Value {
		readonly enabled: boolean;
		readonly canNavigateFn: () => boolean;
	}
}

export const StudioShellNavigationContext = createContext<
	StudioShellNavigationContext.Value | undefined
>(undefined);
