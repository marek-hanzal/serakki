import { useStore } from "@tanstack/react-form";
import { useMemo } from "react";
import type { useEditorCollectionSelectorController } from "~/editor-control/ui/useEditorCollectionSelectorController";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { readFormValuePathFn } from "~/item-authoring/fn/readFormValuePathFn";

/** Selects a collection item only when it contains the form's current validation target. */
export const useFormValidationFocus = (
	value: unknown,
	...collectionPath: ReadonlyArray<PropertyKey>
): useEditorCollectionSelectorController.FocusRequest | undefined => {
	const { form, validationIssues } = useFormSession();
	const values = useStore(form.store, (state) => state.values);
	const attempt = useStore(form.store, (state) => state.submissionAttempts);
	return useMemo(() => {
		if (typeof value !== "object" || value === null) return undefined;
		const valuePath = readFormValuePathFn(values, value);
		const issue = validationIssues[0];
		if (valuePath === undefined || issue === undefined) return undefined;
		const prefix = [
			...valuePath,
			...collectionPath,
		];
		if (!prefix.every((segment, index) => issue.path[index] === segment)) return undefined;
		const index = issue.path[prefix.length];
		return typeof index === "number"
			? {
					index,
					attempt,
				}
			: undefined;
	}, [
		attempt,
		collectionPath,
		validationIssues,
		value,
		values,
	]);
};
