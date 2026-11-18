import { useContext } from "react";

import { StudioHostNavigationContext } from "~/authoring-shell/ui/StudioHostNavigationContext";
import type { StudioHostNavigation } from "~/authoring-shell/type/StudioHostNavigation";

export const useStudioHostNavigation = (): StudioHostNavigation => {
	const navigation = useContext(StudioHostNavigationContext);
	if (navigation === undefined) throw new Error("Studio host navigation is not configured.");
	return navigation;
};
