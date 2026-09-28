import type { Project } from "~/project-authoring/type/Project";
import { createProjectConfigFn } from "~/project-authoring/fn/createProjectConfigFn";
import { prepareProjectConfigFn } from "~/project-authoring/fn/prepareProjectConfigFn";
import { ProjectFormBaseSchema } from "./ProjectFormSchema";
import { match } from "ts-pattern";

/** Gives project form controls the same authoring issues as the persisted config. */
export const createProjectFormSchema = (project: Pick<Project, "config" | "resources">) =>
	ProjectFormBaseSchema.superRefine((value, context) => {
		const { issues } = prepareProjectConfigFn({
			candidate: createProjectConfigFn(project, value),
			project,
			scope: "all",
		});
		for (const issue of issues) {
			if (issue.path[0] === "meta" && issue.path[1] === "board") continue;
			const [head, second, ...tail] = issue.path;
			const path = match(head)
				.with("resources", () =>
					second === "hero"
						? [
								"hero",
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
