import { useContext } from "react";
import type { useStudioShellCommands } from "~studio/authoring-shell/ui/useStudioShellCommands";

import { StudioShellExitContext } from "~studio/authoring-shell/ui/StudioShellExitContext";

/** Descendant outer Back controls borrow the shell's exact guarded exit and pending state. */
export const useStudioShellExit = (): useStudioShellCommands.Output["exit"] => {
	const exit = useContext(StudioShellExitContext);
	if (exit === undefined) throw new Error("Studio shell exit is not configured.");
	return exit;
};
