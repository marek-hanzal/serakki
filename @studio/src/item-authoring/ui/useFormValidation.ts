import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { readStudioFormValidationIssuesFn } from "~studio/studio-control/fn/readStudioFormValidationIssuesFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import type { useStudioCollectionSelectorController } from "~studio/studio-control/ui/useStudioCollectionSelectorController";

export namespace useFormValidation {
	export interface Focus {
		/** The failed Save that requests focus; each attempt is one request. */
		readonly attempt: number;
		/** That Save's first issue, relative to the control's path. */
		readonly path: ReadonlyArray<PropertyKey>;
	}
	export interface Output {
		/** Live issues at or below the path, relative to it; empty before the first failed Save. */
		readonly issues: ReadonlyArray<StudioFormValidationIssue>;
		/** Present only while the latest failed Save's first issue lies at or below the path. */
		readonly focus?: Focus;
		/** For a collection at the path: the entry that holds that first issue. */
		readonly focusRequest?: useStudioCollectionSelectorController.FocusRequest;
	}
}

/**
 * Reads one Item form control's validation at its schema path. Each parent passes its child the
 * exact path and nested controls extend it, so draft values need no distinct object identities.
 * Only the latest failed Save's first issue requests focus, and an edit retires it, so typing
 * never moves focus. `undefined` stands for a value the draft does not hold. `segments`, when
 * given, keeps only issues and focus whose first relative segment it lists, so a control that
 * owns part of a shared object never claims its siblings' fields.
 */
export const useFormValidation = (
	path: ReadonlyArray<PropertyKey> | undefined,
	segments?: ReadonlyArray<PropertyKey>,
): useFormValidation.Output => {
	const { validationIssues, submission } = useFormSession();
	if (path === undefined)
		return {
			issues: [],
		};
	const readFn = (source: ReadonlyArray<StudioFormValidationIssue>) =>
		readStudioFormValidationIssuesFn(source, path).filter(
			(issue) => segments === undefined || segments.includes(issue.path[0]),
		);
	const issues = readFn(validationIssues);
	const [first] = readFn(submission.issues.slice(0, 1));
	if (first === undefined)
		return {
			issues,
		};
	const index = first.path[0];
	return {
		issues,
		focus: {
			attempt: submission.attempt,
			path: first.path,
		},
		focusRequest:
			typeof index === "number"
				? {
						index,
						attempt: submission.attempt,
					}
				: undefined,
	};
};
