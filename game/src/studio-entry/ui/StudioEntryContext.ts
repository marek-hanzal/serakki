import type { StudioFileRouteId } from "~/studio-entry/type/StudioFileRouteId";
import { createContext } from "react";
/** Native route composition supplies the exact parent for shared tool navigation. */
export const StudioEntryContext = createContext<
	StudioFileRouteId<"/desktop/studio/$projectId" | "/studio-demo/studio/$projectId">
>("/desktop/studio/$projectId");
