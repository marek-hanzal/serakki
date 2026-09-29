import { useMemo } from "react";
import { readEditorFormIssuesFn } from "~/editor-control/fn/readEditorFormIssuesFn";

import { readEditorFormValidationMessageFn } from "~/editor-control/fn/readEditorFormValidationMessageFn";
import type { EditorFormValidationIssue } from "~/editor-control/type/EditorFormValidationIssue";
import { useTranslator } from "~/translation/ui/useTranslator";

export namespace useAuthoringFormValidation {
	export interface Props extends readEditorFormIssuesFn.Props {
		readonly submissionAttempts: number;
	}
}

/** Projects the form's published diagnostics without running a second validator. */
export const useAuthoringFormValidation = ({
	readMessageFn,
	errors,
	submissionAttempts,
}: useAuthoringFormValidation.Props): ReadonlyArray<EditorFormValidationIssue> => {
	const translator = useTranslator();
	return useMemo(() => {
		if (submissionAttempts === 0) return [];
		return readEditorFormIssuesFn({
			errors,
			readMessageFn: (issue) =>
				readMessageFn?.(issue) ??
				readEditorFormValidationMessageFn(issue, translator.textFn),
		});
	}, [
		readMessageFn,
		errors,
		submissionAttempts,
		translator,
	]);
};
