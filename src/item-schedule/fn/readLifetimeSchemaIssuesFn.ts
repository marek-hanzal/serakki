import { isMatching } from "ts-pattern";
import type { z } from "zod";
import { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";

/** Reports fields from the authored Lifetime branch when the complete draft is invalid. */
export const readLifetimeSchemaIssuesFn = (
	issues: readonly z.core.$ZodIssue[],
	lifetime: unknown,
) =>
	issues.flatMap((issue) => {
		if (
			issue.code !== "invalid_union" ||
			issue.path[0] !== "lifetime" ||
			issue.path.length !== 1
		)
			return [
				issue,
			];
		const schema = isMatching(
			{
				type: "sequence",
			},
			lifetime,
		)
			? LifetimeSchema.options[0]
			: LifetimeSchema.options[1];
		const parsed = schema.safeParse(lifetime);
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
