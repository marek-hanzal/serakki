import { useContext } from "react";
import { StudioEntryContext } from "~/studio-entry/ui/StudioEntryContext";

export const useStudioEntry = () => {
	const entry = useContext(StudioEntryContext);
	if (entry === undefined) throw new Error("Studio entry provider is unavailable.");
	return entry;
};
