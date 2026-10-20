import { type PropsWithChildren } from "react";

import { EditorHostNavigationContext } from "~/authoring-shell/ui/EditorHostNavigationContext";
import type { EditorHostNavigation } from "~/authoring-shell/type/EditorHostNavigation";

export const EditorHostNavigationProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: EditorHostNavigation;
}>) => (
	<EditorHostNavigationContext.Provider value={value}>
		{children}
	</EditorHostNavigationContext.Provider>
);
