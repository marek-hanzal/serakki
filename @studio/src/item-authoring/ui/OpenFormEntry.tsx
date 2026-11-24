import { useEffect } from "react";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

/**
 * Rendered inside the collection entry open in the Edit panel rail, so that a return to the View
 * reveals it. Mounting records it; closing the pane keeps it as the section's selected entry.
 */
export const OpenFormEntry = ({ uid }: { readonly uid: number }) => {
	const { selectEntryFn } = useFormSession();
	useEffect(() => {
		selectEntryFn(uid);
	}, [
		selectEntryFn,
		uid,
	]);
	return null;
};
