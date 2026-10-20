import { useContext } from "react";

import { EditorHostNavigationContext } from "~/authoring-shell/ui/EditorHostNavigationContext";
import type { EditorHostNavigation } from "~/authoring-shell/type/EditorHostNavigation";

export const useEditorHostNavigation = (): EditorHostNavigation => {
	const navigation = useContext(EditorHostNavigationContext);
	if (navigation === undefined) throw new Error("Editor host navigation is not configured.");
	return navigation;
};
