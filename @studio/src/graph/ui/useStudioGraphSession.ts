import { StudioGraphContext } from "~studio/graph/ui/StudioGraphContext";
import { useContext } from "react";

export const useStudioGraphSession = () => useContext(StudioGraphContext);
