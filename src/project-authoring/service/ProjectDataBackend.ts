import { Context } from "effect";
import { Effect } from "effect";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { type ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
export interface ProjectDataRepository
	extends ProjectRepositoryService,
		Pick<OwnedEditorProjectRepository, "refreshProjectFx"> {}
export interface ProjectDataBackend {
	readonly ownership:
		| {
				readonly type: "ready";
				readonly repository: ProjectDataRepository;
		  }
		| {
				readonly type: "unavailable";
				readonly message: string;
		  };
	readonly diagnostics: Pick<DiagnosticLog, "writeApplicationFx">;
	readonly awaitIdleFx: Effect.Effect<void, ProjectRepositoryError>;
	readonly notifyProjectChangedFn: (
		projectId: string,
		excludeClientId?: string,
		excludeGeneration?: string,
	) => void;
}
export const ProjectDataBackend = Context.Service<ProjectDataBackend>("ProjectDataBackend");
