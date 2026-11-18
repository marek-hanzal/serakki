import { useMemo } from "react";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { readFormValuePathFn } from "~/item-authoring/fn/readFormValuePathFn";

/** Reads submitted schema issues relative to one object already present in the item form. */
export const useFormValidationIssues = (value: object | undefined) => {
	const { values, validationIssues } = useLineAuthoring();
	return useMemo(() => {
		if (value === undefined) return [];
		const path = readFormValuePathFn(values, value);
		return path === undefined ? [] : readStudioFormValidationIssuesFn(validationIssues, path);
	}, [
		validationIssues,
		value,
		values,
	]);
};
