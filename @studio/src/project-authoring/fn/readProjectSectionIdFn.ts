import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";
import { type ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

/** Resolves an untrusted route segment to a Project section. */
export const readProjectSectionIdFn = (value: unknown): ProjectSectionId =>
	ProjectSections.find((section) => section.id === value)?.id ?? "general";
