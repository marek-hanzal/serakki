import { z } from "zod";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import { prepareProjectConfigFn } from "~/project-authoring/fn/prepareProjectConfigFn";
import { applyProjectFormDraftFn } from "~/project-authoring/fn/applyProjectFormDraftFn";
import { ProjectFormSchema } from "./ProjectFormSchema";
import { match } from "ts-pattern";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readSpaceSaveBoardFn } from "~/space-authoring/fn/readSpaceSaveBoardFn";

/** Gives project form controls the same authoring issues as the persisted config. */
export const createProjectFormSchema = (
	project: Pick<ProjectPayloadSchema.Type, "config" | "resources">,
	baseline: ProjectFormSchema.Type,
) =>
	z.custom<ProjectFormSchema.Draft>().transform((draftValue, context) => {
		const parsed = ProjectFormSchema.safeParse(draftValue);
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
		const value = parsed.data;
		for (const [index, space] of value.spaces.entries()) {
			const saved = SpaceSchema.safeParse({
				...space,
				board: readSpaceSaveBoardFn(space),
			});
			if (saved.success) continue;
			for (const issue of saved.error.issues)
				context.addIssue({
					...issue,
					path: [
						"spaces",
						index,
						...issue.path,
					],
				});
		}
		const draft = applyProjectFormDraftFn(project, value, baseline);
		for (const uid of draft.missingSpaceUids)
			context.addIssue({
				code: "custom",
				message: "This edited space was deleted while you were editing.",
				path: [
					"spaces",
					value.spaces.findIndex((space) => space.uid === uid),
				],
			});
		const { issues } = prepareProjectConfigFn({
			candidate: draft.config,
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
		return value;
	});
