import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

export interface ProjectSectionDescriptor {
	readonly id: ProjectSectionId;
	readonly label: string;
	readonly shortcut: string;
}
