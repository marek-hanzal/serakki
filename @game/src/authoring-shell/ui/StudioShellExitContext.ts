import { createContext } from "react";
import type { useStudioShellCommands } from "~/authoring-shell/ui/useStudioShellCommands";

export const StudioShellExitContext = createContext<
	useStudioShellCommands.Output["exit"] | undefined
>(undefined);
