import { useMemo } from "react";
import { readStudioFormIssuesFn } from "~/studio-control/fn/readStudioFormIssuesFn";

import { readStudioFormValidationMessageFn } from "~/studio-control/fn/readStudioFormValidationMessageFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { useTranslator } from "~/translation/ui/useTranslator";

export namespace useAuthoringFormValidation {
	export interface Props extends readStudioFormIssuesFn.Props {
		readonly submissionAttempts: number;
	}
}

/** Projects the form's published diagnostics without running a second validator. */
export const useAuthoringFormValidation = ({
	readMessageFn,
	errors,
	submissionAttempts,
}: useAuthoringFormValidation.Props): ReadonlyArray<StudioFormValidationIssue> => {
	const translator = useTranslator();
	return useMemo(() => {
		if (submissionAttempts === 0) return [];
		return readStudioFormIssuesFn({
			errors,
			readMessageFn: (issue) =>
				readMessageFn?.(issue) ??
				readStudioFormValidationMessageFn(issue, translator.textFn),
		});
	}, [
		readMessageFn,
		errors,
		submissionAttempts,
		translator,
	]);
};
