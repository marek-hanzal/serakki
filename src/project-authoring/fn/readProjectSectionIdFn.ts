import { ProjectSectionIds, type ProjectSectionId } from "~/project-authoring/type/ProjectSections";

/** Resolves an untrusted route segment to a Project section. */
export const readProjectSectionIdFn = (value: unknown): ProjectSectionId =>
	ProjectSectionIds.find((section) => section === value) ?? "general";
