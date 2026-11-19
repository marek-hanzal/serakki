import { useContext } from "react";

import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";

/** Routed shortcuts borrow the Shell's live command and popup admission. */
export const useStudioShellNavigation = (): StudioShellNavigationContext.Value => {
	const navigation = useContext(StudioShellNavigationContext);
	if (navigation === undefined) throw new Error("Studio shell navigation is not configured.");
	return navigation;
};
