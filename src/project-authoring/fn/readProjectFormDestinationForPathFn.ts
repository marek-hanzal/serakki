import { readProjectSectionForPathFn } from "~/project-authoring/fn/readProjectSectionForPathFn";
import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";
import { type ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";
import type { ProjectFormDestination } from "~/project-authoring/type/ProjectFormDestination";

/** Resolves a failed draft's exact Images box or Board Space before routed presentation. */
export const readProjectFormDestinationForPathFn = (
	path: ReadonlyArray<PropertyKey>,
	values: Pick<ProjectFormSchema.Type, "start" | "spaces">,
): ProjectFormDestination => {
	const sectionId = readProjectSectionForPathFn(path);
	const [head, second, third] = path;
	if (head === "start" && second === "initialSpaceUids" && typeof third === "number")
		return {
			sectionId,
			space: values.start.initialSpaceUids[third],
		};
	if (head === "start" && second === "currentSpaceUid")
		return {
			sectionId,
			space: values.start.currentSpaceUid,
		};
	if (head === "spaces" && typeof second === "number")
		return {
			sectionId,
			space: values.spaces[second]?.uid,
		};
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
