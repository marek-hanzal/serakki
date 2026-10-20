import { createContext } from "react";
import type { EditorHostNavigation } from "~/authoring-shell/type/EditorHostNavigation";

export const EditorHostNavigationContext = createContext<EditorHostNavigation | undefined>(
	undefined,
);
