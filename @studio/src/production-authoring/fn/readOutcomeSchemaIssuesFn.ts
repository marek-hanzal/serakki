import { isMatching, match, P } from "ts-pattern";
import type { z } from "zod";
import { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readStudioFormValueAtPathFn } from "~studio/studio-control/fn/readStudioFormValueAtPathFn";

/** Explains an invalid Outcome using the canonical schema for the selected variant. */
export const readOutcomeSchemaIssuesFn = (issues: readonly z.core.$ZodIssue[], draft: unknown) =>
	issues.flatMap((issue) => {
		if (
			!isMatching(
				{
					code: "invalid_union",
				},
				issue,
			) ||
			issue.path.at(-2) !== "outcome" ||
			typeof issue.path.at(-1) !== "number"
		)
			return [
				issue,
			];
		const value = readStudioFormValueAtPathFn(draft, issue.path);
		const schema = match(value)
			.with(
				{
					type: "item",
					subject: P.optional(P.select("subject")),
					target: P.optional(P.select("target")),
				},
				({ subject, target }) =>
					ItemOutcomeSchema.options.find(
						(option) =>
							option.shape.subject.value === subject &&
							option.shape.target.isOptional() === (target === undefined),
					),
			)
			.with(
				{
					type: P.string,
				},
				({ type }) =>
					OutcomeSchema.options.find((option) =>
						match(option)
							.with(
								{
									shape: P.select(),
								},
								(shape) => shape.type.safeParse(type).success,
							)
							.otherwise(() => false),
					),
			)
			.otherwise(() => undefined);
		const diagnosed = schema?.safeParse(value);
		if (diagnosed === undefined || diagnosed.success)
			return [
				issue,
			];
		return diagnosed.error.issues.map((detail) => ({
			...detail,
			path: [
				...issue.path,
				...detail.path,
			],
		}));
	});
