import { createContext, type PropsWithChildren, useContext } from "react";

/** Editor owns leave admission and its lifetime; the host retains both through final navigation. */
export interface EditorHostNavigation {
	readonly leaveFn: (reason: "exit" | "back", signal: AbortSignal) => Promise<void>;
}

const EditorHostNavigationContext = createContext<EditorHostNavigation | undefined>(undefined);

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

export const useEditorHostNavigation = (): EditorHostNavigation => {
	const navigation = useContext(EditorHostNavigationContext);
	if (navigation === undefined) throw new Error("Editor host navigation is not configured.");
	return navigation;
};
