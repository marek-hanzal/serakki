import { useContext } from "react";

import { EditorShellNavigationContext } from "~/authoring-shell/ui/EditorShellNavigationContext";

/** Routed shortcuts borrow the Shell's live command and popup admission. */
export const useEditorShellNavigation = (): EditorShellNavigationContext.Value => {
	const navigation = useContext(EditorShellNavigationContext);
	if (navigation === undefined) throw new Error("Editor shell navigation is not configured.");
	return navigation;
};
