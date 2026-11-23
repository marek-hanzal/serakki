import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readProjectFormValuesFn } from "~studio/project-authoring/fn/readProjectFormValuesFn";
import { readProjectIntroductionFn } from "~studio/project-authoring/fn/readProjectIntroductionFn";
import { type ProjectFormSchema } from "~studio/project-authoring/schema/ProjectFormSchema";

const createProjectConfigFn = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
	value: ProjectFormSchema.Type,
): GameConfigSchema.Type => ({
	...serializeGameConfigFn(project.config),
	meta: {
		...project.config.meta,
		id: value.id,
		title: value.title,
		introduction: readProjectIntroductionFn(value.introduction),
		defaultSpaceSize: value.defaultSpaceSize,
	},
	resources:
		value.icon === 0
			? {}
			: {
					icon: value.icon,
				},
	start: value.start,
});

/** Applies only this draft's authored delta to the latest config; the write gate rejects broken references. */
export const applyProjectFormDraftFn = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
	value: ProjectFormSchema.Type,
	baseline: ProjectFormSchema.Type,
): GameConfigSchema.Type => {
	const next = readProjectFormValuesFn(project);
	if (value.start.timeOfDayMs !== baseline.start.timeOfDayMs)
		next.start.timeOfDayMs = value.start.timeOfDayMs;
	if (value.id !== baseline.id) next.id = value.id;
	if (value.title !== baseline.title) next.title = value.title;
	if (value.icon !== baseline.icon) next.icon = value.icon;
	if (value.introduction !== baseline.introduction) next.introduction = value.introduction;
	// biome-ignore lint/plugin/review-if-heavy-block: Each field is compared with its own baseline so saving one edit preserves unrelated updates in the current draft.
	if (value.defaultSpaceSize.width !== baseline.defaultSpaceSize.width)
		next.defaultSpaceSize.width = value.defaultSpaceSize.width;
	if (value.defaultSpaceSize.height !== baseline.defaultSpaceSize.height)
		next.defaultSpaceSize.height = value.defaultSpaceSize.height;
	if (value.start.currentSpaceUid !== baseline.start.currentSpaceUid)
		next.start.currentSpaceUid = value.start.currentSpaceUid;

	const baselineInitial = new Set(baseline.start.initialSpaceUids);
	const draftInitial = new Set(value.start.initialSpaceUids);
	next.start.initialSpaceUids = next.start.initialSpaceUids.filter(
		(uid) => !baselineInitial.has(uid) || draftInitial.has(uid),
	);
	for (const uid of value.start.initialSpaceUids)
		if (!baselineInitial.has(uid) && !next.start.initialSpaceUids.includes(uid))
			next.start.initialSpaceUids.push(uid);

	return structuredClone(createProjectConfigFn(project, next));
};
