import { createContext } from "react";
import { useStudioGraphController } from "~/graph/ui/useStudioGraphController";

export const StudioGraphContext = createContext<useStudioGraphController.Output>({
	status: "loading",
});
