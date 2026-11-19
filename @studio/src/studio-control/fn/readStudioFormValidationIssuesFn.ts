import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

/** Projects issues below one collection or object path into that value's local coordinates. */
export const readStudioFormValidationIssuesFn = (
	issues: ReadonlyArray<StudioFormValidationIssue>,
	prefix: ReadonlyArray<PropertyKey>,
): ReadonlyArray<StudioFormValidationIssue> =>
	issues.flatMap((issue) =>
		prefix.every((segment, index) => issue.path[index] === segment)
			? [
					{
						message: issue.message,
						path: issue.path.slice(prefix.length),
					},
				]
			: [],
	);
