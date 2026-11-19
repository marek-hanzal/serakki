import { useContext } from "react";

import { FormContext } from "~studio/item-authoring/ui/FormContext";

/** Reads the exact local item form session owned by the item form parent route. */
export const useFormSession = () => {
	const session = useContext(FormContext);
	if (session === undefined) {
		throw new Error("Item section routes require FormProvider.");
	}
	return session;
};
