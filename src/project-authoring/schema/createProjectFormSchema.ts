import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import { createProjectConfigFn } from "~/project-authoring/fn/createProjectConfigFn";
import { prepareProjectConfigFn } from "~/project-authoring/fn/prepareProjectConfigFn";
import { applyProjectFormDraftFn } from "~/project-authoring/fn/applyProjectFormDraftFn";
import type { ProjectFormSchema } from "./ProjectFormSchema";
import { ProjectFormBaseSchema } from "./ProjectFormSchema";
import { match } from "ts-pattern";

/** Gives project form controls the same authoring issues as the persisted config. */
export const createProjectFormSchema = (
	project: Pick<ProjectPayloadSchema.Type, "config" | "resources">,
	baseline?: ProjectFormSchema.Type,
) =>
	ProjectFormBaseSchema.superRefine((value, context) => {
		const draft =
			baseline === undefined ? undefined : applyProjectFormDraftFn(project, value, baseline);
		for (const uid of draft?.missingTemplateUids ?? [])
			context.addIssue({
				code: "custom",
				message: "This edited template was deleted while you were editing.",
				path: [
					"templates",
					value.templates.findIndex((template) => template.uid === uid),
				],
			});
		for (const space of draft?.missingStartSpaces ?? [])
			context.addIssue({
				code: "custom",
				message: "This edited initial space was deleted while you were editing.",
				path: [
					"start",
					"spaces",
					value.start.spaces.findIndex((entry) => entry.space === space),
				],
			});
		const { issues } = prepareProjectConfigFn({
			candidate: draft?.config ?? createProjectConfigFn(project, value),
			project,
			scope: "all",
		});
		for (const issue of issues) {
			if (issue.path[0] === "meta" && issue.path[1] === "board") continue;
			const [head, second, ...tail] = issue.path;
			const path = match(head)
				.with("resources", () =>
					second === "hero" || second === "icon"
						? [
								second,
							]
						: [
								"avatars",
								second,
							],
				)
				.with("meta", () => [
					second,
					...tail,
				])
				.otherwise(() => [
					...issue.path,
				]);
			context.addIssue({
				code: "custom",
				message: issue.message,
				path,
			});
		}
	});
