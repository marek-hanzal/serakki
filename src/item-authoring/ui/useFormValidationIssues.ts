import { useStore } from "@tanstack/react-form";
import { useMemo } from "react";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { readFormValuePathFn } from "~/item-authoring/fn/readFormValuePathFn";

/** Reads submitted schema issues relative to one object already present in the item form. */
export const useFormValidationIssues = (value: object | undefined) => {
	const { form, validationIssues } = useFormSession();
	const values = useStore(form.store, (state) => state.values);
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
