import { readProjectSectionForPathFn } from "~studio/project-authoring/fn/readProjectSectionForPathFn";
import { type ProjectFormSchema } from "~studio/project-authoring/schema/ProjectFormSchema";
import type { ProjectFormDestination } from "~studio/project-authoring/type/ProjectFormDestination";

/** Resolves a failed draft's section and the Space to reveal for Board issues. */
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
	return {
		sectionId,
	};
};
