import { match, P } from "ts-pattern";
import { z } from "zod";
import { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

/** Explains an invalid Outcome using the canonical schema for the selected variant. */
export const readOutcomeSchemaIssuesFn = (issue: z.core.$ZodIssue, draft: unknown) => {
	if (issue.code !== "invalid_union")
		return [
			issue,
		];
	let value = draft;
	for (const segment of issue.path) {
		if (typeof value !== "object" || value === null)
			return [
				issue,
			];
		value = Reflect.get(value, segment);
	}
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
				OutcomeSchema.options.find(
					(option) =>
						option instanceof z.ZodObject && option.shape.type.safeParse(type).success,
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
};
