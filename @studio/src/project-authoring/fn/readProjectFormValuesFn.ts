import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectFormSchema } from "~studio/project-authoring/schema/ProjectFormSchema";

/** Detached authored values also define the baseline of one Project draft. */
export const readProjectFormValuesFn = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
): ProjectFormSchema.Type => ({
	id: project.config.meta.id,
	title: project.config.meta.title,
	icon: project.config.resources.icon ?? 0,
	introduction: project.config.meta.introduction ?? "",
	defaultSpaceSize: {
		...project.config.meta.defaultSpaceSize,
	},
	start: {
		timeOfDayMs: project.config.start.timeOfDayMs,
		currentSpaceUid: project.config.start.currentSpaceUid,
		initialSpaceUids: [
			...project.config.start.initialSpaceUids,
		],
	},
});
