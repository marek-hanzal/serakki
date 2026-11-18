import { type PropsWithChildren } from "react";

import { StudioHostNavigationContext } from "~/authoring-shell/ui/StudioHostNavigationContext";
import type { StudioHostNavigation } from "~/authoring-shell/type/StudioHostNavigation";

export const StudioHostNavigationProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: StudioHostNavigation;
}>) => (
	<StudioHostNavigationContext.Provider value={value}>
		{children}
	</StudioHostNavigationContext.Provider>
);
