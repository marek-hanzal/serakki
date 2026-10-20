import { EditorGraphContext } from "~/graph/ui/EditorGraphContext";
import { useContext } from "react";

export const useEditorGraphSession = () => useContext(EditorGraphContext);
