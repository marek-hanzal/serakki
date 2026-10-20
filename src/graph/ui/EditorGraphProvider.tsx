import { EditorGraphContext } from "~/graph/ui/EditorGraphContext";
import { type PropsWithChildren } from "react";
import { useEditorGraphController } from "~/graph/ui/useEditorGraphController";

/** Publishes the exact route-owned graph session without owning its worker lifecycle. */
export const EditorGraphProvider = ({ children }: PropsWithChildren) => {
	const session = useEditorGraphController();
	return <EditorGraphContext value={session}>{children}</EditorGraphContext>;
};
