import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import { createItemAuthoringValidatorFn } from "~/item-authoring/fn/createItemAuthoringValidatorFn";
import { FormSchema } from "./FormSchema";

/** Gives the Editor field-level feedback from the same decision used for saving. */
export const createFormSchema = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
	_itemUid: string,
) => {
	const validateItemFn = createItemAuthoringValidatorFn(project.config);
	return FormSchema.superRefine((item, context) => {
		for (const issue of validateItemFn(item))
			context.addIssue({
				code: "custom",
				message: issue.message,
				path: [
					...issue.path,
				],
			});
	});
};
