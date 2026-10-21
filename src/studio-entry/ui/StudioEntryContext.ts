import { createContext } from "react";
/** Native route composition supplies the exact parent for shared tool navigation. */
export const StudioEntryContext = createContext<
	"/desktop/studio/$projectId" | "/my/studio/$projectId" | "/studio-demo/studio/$projectId"
>("/desktop/studio/$projectId");
