import { useContext } from "react";
import { StudioEntryContext } from "~/editor-entry/ui/StudioEntryContext";

export const useStudioEntry = () => useContext(StudioEntryContext);
