import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";

export interface ProjectFormDestination {
	readonly avatar?: number;
	readonly space?: string;
	readonly sectionId: ProjectSectionId;
}
