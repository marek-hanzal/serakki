import { createContext, useContext, type PropsWithChildren } from "react";
import { useEditorGraphController } from "~/graph/ui/useEditorGraphController";

const EditorGraphContext = createContext<useEditorGraphController.Output>({
	status: "loading",
});

/** Publishes the exact route-owned graph session without owning its worker lifecycle. */
export const EditorGraphProvider = ({ children }: PropsWithChildren) => {
	const session = useEditorGraphController();
	return <EditorGraphContext value={session}>{children}</EditorGraphContext>;
};

export const useEditorGraphSession = () => useContext(EditorGraphContext);
