import { createContext } from "react";

export namespace EditorShellNavigationContext {
	export interface Value {
		readonly enabled: boolean;
		readonly canNavigateFn: () => boolean;
	}
}

export const EditorShellNavigationContext = createContext<
	EditorShellNavigationContext.Value | undefined
>(undefined);
