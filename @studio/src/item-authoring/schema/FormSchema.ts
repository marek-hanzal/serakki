import { readOutcomeSchemaIssuesFn } from "~studio/production-authoring/fn/readOutcomeSchemaIssuesFn";
import { normalizeLineDraftFn } from "~studio/production-authoring/fn/normalizeLineDraftFn";
import { z } from "zod";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

import type { FormValues } from "~studio/item-authoring/type/FormValues";

/**
 * Validates the local item-form representation and emits one canonical item.
 *
 * Blank required numbers remain `NaN`, so the canonical ItemSchema reports them
 * at their exact field path instead of silently coercing them to zero.
 */
export const FormSchema = z.custom<FormValues>().transform((candidate, context) => {
	const { description, keywords, ...item } = candidate;
	const canonical = {
		...item,
		...(item.production === undefined
			? {}
			: {
					production: {
						...item.production,
						lines: item.production.lines.map(normalizeLineDraftFn),
					},
				}),
		interval: item.interval?.length ? item.interval : undefined,
		...((keywords?.trim() ?? "") === ""
			? {}
			: {
					keywords,
				}),
		...(description.trim() === ""
			? {}
			: {
					description,
				}),
	};
	const result = ItemSchema.safeParse(canonical);
	if (result.success) return result.data;
	for (const issue of readOutcomeSchemaIssuesFn(result.error.issues, canonical)) {
		context.addIssue({
			...issue,
			path: [
				...issue.path,
			],
		});
	}
	return z.NEVER;
});
