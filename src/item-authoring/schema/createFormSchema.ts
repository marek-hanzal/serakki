import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import { createItemAuthoringValidatorFn } from "~/item-authoring/fn/createItemAuthoringValidatorFn";
import { FormSchema } from "./FormSchema";
import { z } from "zod";
import type { FormValues } from "~/item-authoring/type/FormValues";
import { applyGroupMembershipChangesFn } from "~/item-authoring/fn/applyGroupMembershipChangesFn";

/** Gives the Studio field-level feedback from the same decision used for saving. */
export const createFormSchema = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
	_itemUid: string,
) => {
	const validateSavedConfigItemFn = createItemAuthoringValidatorFn(project.config);
	return z.custom<FormValues>().transform((values, context) => {
		const parsed = FormSchema.safeParse(values);
		if (!parsed.success) {
			for (const issue of parsed.error.issues)
				context.addIssue({
					...issue,
					path: [
						...issue.path,
					],
				});
			return z.NEVER;
		}
		const candidate = applyGroupMembershipChangesFn({
			config: project.config,
			changes: values.groupMembershipChanges,
		});
		if (!candidate.success) {
			context.addIssue({
				code: "custom",
				path: [
					"groups",
				],
				message: candidate.message,
			});
			return z.NEVER;
		}
		const item = parsed.data;
		const validateItemFn =
			candidate.config === project.config
				? validateSavedConfigItemFn
				: createItemAuthoringValidatorFn(candidate.config, project.config);
		for (const issue of validateItemFn(item))
			context.addIssue({
				code: "custom",
				message: issue.message,
				path: [
					...issue.path,
				],
			});
		return item;
	});
};
