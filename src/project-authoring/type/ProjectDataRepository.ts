import type { OwnedEditorProjectRepository } from "~/project-authoring/type/OwnedEditorProjectRepository";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

export interface ProjectDataRepository
	extends ProjectRepository.Service,
		Pick<OwnedEditorProjectRepository, "refreshProjectFx"> {}
