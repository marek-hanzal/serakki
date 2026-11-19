import { createContext } from "react";
import { useStudioGraphController } from "~studio/graph/ui/useStudioGraphController";

export const StudioGraphContext = createContext<useStudioGraphController.Output>({
	status: "loading",
});
