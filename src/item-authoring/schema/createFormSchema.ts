import type { Project } from "~/project-authoring/type/Project";
import { readItemAuthoringIssuesFn } from "~/item-authoring/fn/readItemAuthoringIssuesFn";
import { FormSchema } from "./FormSchema";

/** Gives the Editor field-level feedback from the same decision used for saving. */
export const createFormSchema = (project: Pick<Project, "config">, _itemUid: string) =>
	FormSchema.superRefine((item, context) => {
		for (const issue of readItemAuthoringIssuesFn(item, project.config))
			context.addIssue({
				code: "custom",
				message: issue.message,
				path: [
					...issue.path,
				],
			});
	});
