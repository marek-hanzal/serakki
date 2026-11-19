import { useMemo } from "react";
import { readStudioFormIssuesFn } from "~studio/studio-control/fn/readStudioFormIssuesFn";

import { readStudioFormValidationMessageFn } from "~studio/studio-control/fn/readStudioFormValidationMessageFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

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
	return useMemo(() => {
		if (submissionAttempts === 0) return [];
		return readStudioFormIssuesFn({
			errors,
			readMessageFn: (issue) =>
				readMessageFn?.(issue) ?? readStudioFormValidationMessageFn(issue),
		});
	}, [
		readMessageFn,
		errors,
		submissionAttempts,
	]);
};
