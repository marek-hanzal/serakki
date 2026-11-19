import { createContext } from "react";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";

export const StudioHostNavigationContext = createContext<StudioHostNavigation | undefined>(
	undefined,
);
