import { useMemo } from "react";
import type { useStudioCollectionSelectorController } from "~studio/studio-control/ui/useStudioCollectionSelectorController";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { readFormValuePathFn } from "~studio/item-authoring/fn/readFormValuePathFn";

/** Selects a collection item only when it contains the first issue of the latest Save attempt. */
export const useFormValidationFocus = (
	value: unknown,
): useStudioCollectionSelectorController.FocusRequest | undefined => {
	const { values, submission } = useLineAuthoring();
	return useMemo(() => {
		if (typeof value !== "object" || value === null) return undefined;
		const valuePath = readFormValuePathFn(values, value);
		const issue = submission.issues[0];
		if (valuePath === undefined || issue === undefined) return undefined;
		if (!valuePath.every((segment, index) => issue.path[index] === segment)) return undefined;
		const index = issue.path[valuePath.length];
		return typeof index === "number"
			? {
					index,
					attempt: submission.attempt,
				}
			: undefined;
	}, [
		submission,
		value,
		values,
	]);
};
