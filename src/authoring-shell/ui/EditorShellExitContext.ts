import { createContext } from "react";
import type { useEditorShellCommands } from "~/authoring-shell/ui/useEditorShellCommands";

export const EditorShellExitContext = createContext<
	useEditorShellCommands.Output["exit"] | undefined
>(undefined);
