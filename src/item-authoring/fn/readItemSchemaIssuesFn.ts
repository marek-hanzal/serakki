import { isMatching, P } from "ts-pattern";
import type { z } from "zod";
import { readImmediateActionSchemaIssuesFn } from "~/production-authoring/fn/readImmediateActionSchemaIssuesFn";
import { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import { readOutcomeSchemaIssuesFn } from "~/production-authoring/fn/readOutcomeSchemaIssuesFn";
import { readStudioFormValueAtPathFn } from "~/studio-control/fn/readStudioFormValueAtPathFn";

/** Explains rejected branches and Outcomes at their exact authored field paths. */
export const readItemSchemaIssuesFn = (
	candidate: unknown,
	error: z.ZodError,
): readonly z.core.$ZodIssue[] => {
	const issues = readImmediateActionSchemaIssuesFn(error.issues, candidate).flatMap((issue) => {
		if (
			!isMatching(
				{
					code: "invalid_union",
					path: [
						"interactions",
						P.number,
						P.union("dragged", "receiver"),
					],
				},
				issue,
			)
		)
			return [
				issue,
			];
		const branch = readStudioFormValueAtPathFn(candidate, issue.path);
		const parsed = (
			Array.isArray(branch) ? WeightedLinesSchema : DirectOutcomeSequenceSchema
		).safeParse(branch);
		return parsed.success
			? [
					issue,
				]
			: parsed.error.issues.map((detail) => ({
					...detail,
					path: [
						...issue.path,
						...detail.path,
					],
				}));
	});
	return readOutcomeSchemaIssuesFn(issues, candidate);
};
