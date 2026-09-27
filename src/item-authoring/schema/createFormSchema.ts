import type { Project } from "~/project-authoring/type/Project";
import { prepareItemForSaveFn } from "~/item-authoring/fn/prepareItemForSaveFn";
import { FormSchema } from "./FormSchema";

/** Gives the Editor field-level feedback from the same decision used for saving. */
export const createFormSchema = (project: Pick<Project, "config">, _itemUid: string) =>
	FormSchema.superRefine((item, context) => {
		const result = prepareItemForSaveFn({
			candidate: item,
			config: project.config,
		});
		if (result.success) return;
		for (const issue of result.issues)
			context.addIssue({
				code: "custom",
				message: issue.message,
				path: [
					...issue.path,
				],
			});
	});
