import { createContext, type PropsWithChildren, useContext } from "react";

/** The outer host owns destinations; Editor owns the guarded decision to leave. */
export interface EditorHostNavigation {
	readonly leaveFn: (reason: "exit" | "back") => Promise<void>;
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
