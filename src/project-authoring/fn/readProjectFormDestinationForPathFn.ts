import { readProjectSectionForPathFn } from "~/project-authoring/fn/readProjectSectionForPathFn";
import {
	ProjectAvatarKeys,
	type ProjectFormSchema,
} from "~/project-authoring/schema/ProjectFormSchema";
import type { ProjectSectionId } from "~/project-authoring/type/ProjectSections";

export interface ProjectFormDestination {
	readonly avatar?: number;
	readonly space?: number;
	readonly sectionId: ProjectSectionId;
}

/** Resolves a failed draft's exact Images box or Board Space before routed presentation. */
export const readProjectFormDestinationForPathFn = (
	path: ReadonlyArray<PropertyKey>,
	values: Pick<ProjectFormSchema.Type, "start" | "templates">,
): ProjectFormDestination => {
	const sectionId = readProjectSectionForPathFn(path);
	const [head, second, third] = path;
	if (head === "start" && second === "spaces" && typeof third === "number")
		return {
			sectionId,
			space: values.start.spaces[third]?.space,
		};
	if (head === "templates" && typeof second === "number") {
		const uid = values.templates[second]?.uid;
		return {
			sectionId,
			space: values.start.spaces.find((entry) => entry.templateUid === uid)?.space,
		};
	}
	const avatar =
		head === "avatars" && typeof second === "string"
			? ProjectAvatarKeys.findIndex((slot) => slot === second)
			: -1;
	return sectionId === "images" && avatar >= 0
		? {
				avatar,
				sectionId,
			}
		: {
				sectionId,
			};
};
