import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";

/** Detached authored values also define the baseline of one Project draft. */
export const readProjectFormValuesFn = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
): ProjectFormSchema.Type => ({
	title: project.config.meta.title,
	runtime: project.config.meta.runtime,
	icon: project.config.resources.icon ?? "",
	introduction: project.config.meta.introduction ?? "",
	hero: project.config.resources.hero,
	avatars: {
		"avatar-01": project.config.resources["avatar-01"] ?? "",
		"avatar-02": project.config.resources["avatar-02"] ?? "",
		"avatar-03": project.config.resources["avatar-03"] ?? "",
		"avatar-04": project.config.resources["avatar-04"] ?? "",
		"avatar-05": project.config.resources["avatar-05"] ?? "",
		"avatar-06": project.config.resources["avatar-06"] ?? "",
		"avatar-07": project.config.resources["avatar-07"] ?? "",
		"avatar-08": project.config.resources["avatar-08"] ?? "",
	},
	board: {
		...project.config.meta.board,
	},
	templates: (project.config.templates ?? []).map((template) => ({
		...template,
		board: template.board.map((cell) => ({
			...cell,
		})),
	})),
	start: {
		currentSpace: project.config.start.currentSpace,
		spaces: project.config.start.spaces.map((entry) => ({
			...entry,
		})),
	},
});
