import type { readEditorFormValidationMessageFn } from "./readEditorFormValidationMessageFn";
import type { EditorFormValidationIssue } from "~/editor-control/type/EditorFormValidationIssue";

export namespace readEditorFormIssuesFn {
	export interface Props {
		readonly errors:
			| Readonly<Record<string, readonly readEditorFormValidationMessageFn.Issue[]>>
			| undefined;
		readonly readMessageFn?: (issue: readEditorFormValidationMessageFn.Issue) => string;
	}
}

/** Projects form-owned Standard Schema errors for field feedback and invalid-section navigation. */
export const readEditorFormIssuesFn = ({
	errors,
	readMessageFn,
}: readEditorFormIssuesFn.Props): ReadonlyArray<EditorFormValidationIssue> => {
	if (errors === undefined) return [];
	return Object.values(errors)
		.flat()
		.map((issue) => ({
			message: readMessageFn?.(issue) ?? issue.message,
			path: (issue.path ?? []).map((segment) =>
				typeof segment === "object" ? segment.key : segment,
			),
		}));
};
