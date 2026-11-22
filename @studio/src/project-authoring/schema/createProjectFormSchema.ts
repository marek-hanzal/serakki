import { z } from "zod";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import { applyProjectFormDraftFn } from "~studio/project-authoring/fn/applyProjectFormDraftFn";
import { ProjectFormSchema } from "./ProjectFormSchema";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readSpaceSaveBoardFn } from "~studio/space-authoring/fn/readSpaceSaveBoardFn";

/**
 * Gives project form controls the shape issues of the persisted config and stale-Space conflicts.
 * Reference admission belongs to the repository write gate, which reports newly broken ones on Save.
 */
export const createProjectFormSchema = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
	baseline: ProjectFormSchema.Type,
) =>
	z.custom<ProjectFormSchema.Type>().transform((draftValue, context) => {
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
		return value;
	});
