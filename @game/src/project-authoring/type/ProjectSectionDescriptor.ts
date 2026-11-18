import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";

export interface ProjectSectionDescriptor {
	readonly id: ProjectSectionId;
	readonly label: string;
	readonly shortcut: string;
}
