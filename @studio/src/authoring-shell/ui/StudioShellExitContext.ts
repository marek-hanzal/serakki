import { createContext } from "react";
import type { useStudioShellCommands } from "~studio/authoring-shell/ui/useStudioShellCommands";

export const StudioShellExitContext = createContext<
	useStudioShellCommands.Output["exit"] | undefined
>(undefined);
