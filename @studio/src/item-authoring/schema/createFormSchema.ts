import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readOutcomeSchemaIssuesFn } from "~studio/production-authoring/fn/readOutcomeSchemaIssuesFn";
import { normalizeLineDraftFn } from "~studio/production-authoring/fn/normalizeLineDraftFn";
import { createItemAuthoringValidatorFn } from "~studio/item-authoring/fn/createItemAuthoringValidatorFn";
import { z } from "zod";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { FormValues } from "~studio/item-authoring/type/FormValues";

/**
 * Validates the local item-form representation into one canonical item and gives the Studio
 * field-level feedback from the same decision used for saving.
 *
 * Blank required numbers remain `NaN`, so the canonical ItemSchema reports them
 * at their exact field path instead of silently coercing them to zero.
 */
export const createFormSchema = (project: Pick<ProjectPayloadSchema.Type, "config">) => {
	const validateItemFn = createItemAuthoringValidatorFn(project.config);
	return z.custom<FormValues>().transform((candidate, context) => {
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
		if (!result.success) {
			for (const issue of readOutcomeSchemaIssuesFn(result.error.issues, canonical))
				context.addIssue({
					...issue,
					path: [
						...issue.path,
					],
				});
			return z.NEVER;
		}
		for (const issue of validateItemFn(result.data))
			context.addIssue({
				code: "custom",
				message: issue.message,
				path: [
					...issue.path,
				],
			});
		return result.data;
	});
};
