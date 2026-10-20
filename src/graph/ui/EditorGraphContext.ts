import { createContext } from "react";
import { useEditorGraphController } from "~/graph/ui/useEditorGraphController";

export const EditorGraphContext = createContext<useEditorGraphController.Output>({
	status: "loading",
});
