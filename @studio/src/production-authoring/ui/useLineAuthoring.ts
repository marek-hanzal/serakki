import { useContext } from "react";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";

/** The nearest subtree scope, or the Item form's own selection outside every scoped subtree. */
export const useLineAuthoring = (): LineAuthoringContext.Value => {
	const { selection } = useFormSession();
	return (
		useContext(LineAuthoringContext) ?? {
			selection,
		}
	);
};
