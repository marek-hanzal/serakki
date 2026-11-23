import { useMemo } from "react";
import { readStudioFormValidationIssuesFn } from "~studio/studio-control/fn/readStudioFormValidationIssuesFn";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { readFormValuePathFn } from "~studio/item-authoring/fn/readFormValuePathFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

/**
 * Reads issues relative to one object already present in the item form: the live
 * `validationIssues` by default, or another form-wide list such as the latest Save submission.
 */
export const useFormValidationIssues = (
	value: object | undefined,
	issues?: readonly StudioFormValidationIssue[],
) => {
	const { value: item, validationIssues } = useFormSession();
	const source = issues ?? validationIssues;
	return useMemo(() => {
		if (value === undefined) return [];
		const path = readFormValuePathFn(item, value);
		return path === undefined ? [] : readStudioFormValidationIssuesFn(source, path);
	}, [
		item,
		source,
		value,
	]);
};
