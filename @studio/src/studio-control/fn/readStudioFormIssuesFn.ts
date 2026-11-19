import { match, P } from "ts-pattern";
import type { readStudioFormValidationMessageFn } from "./readStudioFormValidationMessageFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

export namespace readStudioFormIssuesFn {
	export interface Props {
		readonly errors:
			| Readonly<Record<string, readonly readStudioFormValidationMessageFn.Issue[]>>
			| undefined;
		readonly readMessageFn?: (issue: readStudioFormValidationMessageFn.Issue) => string;
	}
}

/** Projects form-owned Standard Schema errors for field feedback and invalid-section navigation. */
export const readStudioFormIssuesFn = ({
	errors,
	readMessageFn,
}: readStudioFormIssuesFn.Props): ReadonlyArray<StudioFormValidationIssue> => {
	if (errors === undefined) return [];
	return Object.values(errors)
		.flat()
		.map((issue) => ({
			message: readMessageFn?.(issue) ?? issue.message,
			path: (issue.path ?? []).map((segment) =>
				match(segment)
					.with(
						{
							key: P.select(),
						},
						(key) => key,
					)
					.otherwise((segment) => segment),
			),
		}));
};
