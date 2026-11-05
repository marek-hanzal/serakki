import { z } from "zod";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemSchemaIssuesFn } from "~/item-authoring/fn/readItemSchemaIssuesFn";

import type { FormValues } from "~/item-authoring/type/FormValues";

/**
 * Validates the local item-form representation and emits one canonical item.
 *
 * Blank required numbers remain `NaN`, so the canonical ItemSchema reports them
 * at their exact field path instead of silently coercing them to zero.
 */
export const FormSchema = z.custom<FormValues>().transform((candidate, context) => {
	const {
		description,
		keywords,
		groupMembershipChanges: _groupMembershipChanges,
		...item
	} = candidate;
	const canonical = {
		...item,
		...(item.lines === undefined
			? {}
			: {
					lines: item.lines.map((line) => ({
						...line,
						...(line.description?.trim()
							? {
									description: line.description,
								}
							: {
									description: undefined,
								}),
					})),
				}),
		...(item.production === undefined
			? {}
			: {
					production: {
						...item.production,
						lines: item.production.lines.map((production) => ({
							...production,
							line: {
								...production.line,
								description: production.line.description?.trim()
									? production.line.description
									: undefined,
							},
						})),
					},
				}),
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
	for (const issue of readItemSchemaIssuesFn(canonical, result.error)) {
		context.addIssue({
			...issue,
			path: [
				...issue.path,
			],
		});
	}
	return z.NEVER;
});

export type FormSchema = typeof FormSchema;

export namespace FormSchema {
	export type Type = z.infer<FormSchema>;
}
