import { useContext } from "react";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";

export const useLineAuthoring = () => {
	const context = useContext(LineAuthoringContext);
	if (context === undefined) throw new Error("Line controls require an owning authoring draft.");
	return context;
};
