import { createContext, useContext } from "react";
/** Native route composition supplies the exact parent for shared tool navigation. */
const StudioEntryContext = createContext<
	"/desktop/studio/$projectId" | "/my/studio/$projectId" | "/editor-demo/studio/$projectId"
>("/desktop/studio/$projectId");
export const StudioEntryProvider = StudioEntryContext.Provider;
export const useStudioEntry = () => useContext(StudioEntryContext);
