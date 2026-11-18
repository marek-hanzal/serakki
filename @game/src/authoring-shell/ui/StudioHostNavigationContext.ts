import { createContext } from "react";
import type { StudioHostNavigation } from "~/authoring-shell/type/StudioHostNavigation";

export const StudioHostNavigationContext = createContext<StudioHostNavigation | undefined>(
	undefined,
);
