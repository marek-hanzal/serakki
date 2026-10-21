import { StudioGraphContext } from "~/graph/ui/StudioGraphContext";
import { useContext } from "react";

export const useStudioGraphSession = () => useContext(StudioGraphContext);
