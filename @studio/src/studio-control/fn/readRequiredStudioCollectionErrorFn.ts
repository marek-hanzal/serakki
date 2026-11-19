import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

/** Maps a schema's missing collection index back to its visible collection selector. */
export const readRequiredStudioCollectionErrorFn = (
	issues: ReadonlyArray<StudioFormValidationIssue>,
	count: number,
	minimum: number,
	message: string,
	...path: ReadonlyArray<PropertyKey>
) => {
	if (count >= minimum) return undefined;
	return issues.some(
		(issue) =>
			path.every((segment, index) => issue.path[index] === segment) &&
			typeof issue.path[path.length] === "number",
	)
		? message
		: undefined;
};
