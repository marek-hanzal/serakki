import type { OwnedStudioProjectRepository } from "~/project-authoring/type/OwnedStudioProjectRepository";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

export interface ProjectDataRepository
	extends ProjectRepository.Service,
		Pick<OwnedStudioProjectRepository, "refreshProjectFx"> {}
