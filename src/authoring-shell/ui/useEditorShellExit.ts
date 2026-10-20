import { useContext } from "react";
import type { useEditorShellCommands } from "~/authoring-shell/ui/useEditorShellCommands";

import { EditorShellExitContext } from "~/authoring-shell/ui/EditorShellExitContext";

/** Descendant outer Back controls borrow the shell's exact guarded exit and pending state. */
export const useEditorShellExit = (): useEditorShellCommands.Output["exit"] => {
	const exit = useContext(EditorShellExitContext);
	if (exit === undefined) throw new Error("Editor shell exit is not configured.");
	return exit;
};
