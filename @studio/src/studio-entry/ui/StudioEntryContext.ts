import type { FileRoutesByPath } from "@tanstack/react-router";
import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createContext } from "react";
/** Native route composition supplies the exact parent URL for shared tool navigation. */
export const StudioEntryContext = createContext<
	| FileRoutesByPath[StudioFileRouteId<
			"/_app/studio/$projectId" | "/studio-demo/studio/$projectId"
	  >]["fullPath"]
	| undefined
>(undefined);
