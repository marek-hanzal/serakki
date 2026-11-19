import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";
import { type ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

/** Resolves an untrusted route segment to a Project section. */
export const readProjectSectionIdFn = (value: unknown): ProjectSectionId =>
	ProjectSectionIds.find((section) => section === value) ?? "general";
