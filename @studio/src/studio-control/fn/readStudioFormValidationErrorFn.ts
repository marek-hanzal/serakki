import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

/** Reads the first issue owned by one exact form-control path. */
export const readStudioFormValidationErrorFn = (
	issues: ReadonlyArray<StudioFormValidationIssue>,
	...path: ReadonlyArray<PropertyKey>
) =>
	issues.find(
		(issue) =>
			path.length <= issue.path.length &&
			path.every((segment, index) => issue.path[index] === segment),
	)?.message;
