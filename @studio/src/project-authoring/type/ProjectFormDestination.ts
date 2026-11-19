import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

export interface ProjectFormDestination {
	readonly space?: number;
	readonly sectionId: ProjectSectionId;
}
