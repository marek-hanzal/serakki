import { useContext } from "react";
import { StudioEntryContext } from "~/studio-entry/ui/StudioEntryContext";

export const useStudioEntry = () => useContext(StudioEntryContext);
