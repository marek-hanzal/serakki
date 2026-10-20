import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";

export interface ProjectFormDestination {
	readonly avatar?: number;
	readonly space?: number;
	readonly sectionId: ProjectSectionId;
}
