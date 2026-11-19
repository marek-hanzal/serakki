import { createContext } from "react";
import type { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

/** A retained editor pins only its parent visit; the host context stays live through its exit. */
export const StudioFormPanelScopeContext = createContext<StudioFormPanelsContext.Slot | undefined>(
	undefined,
);
