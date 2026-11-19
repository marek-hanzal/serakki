import { Context, Effect, type Semaphore } from "effect";
import type { StudioDiagnosticLog } from "~studio/application-diagnostics/service/StudioDiagnosticLog";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { StudioProjectServiceOwnership } from "~studio/project-authoring/service/StudioProjectServiceOwnership";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import type { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
export interface ProjectBackend {
	readonly ownership: StudioProjectServiceOwnership;
	readonly diagnostics: Pick<StudioDiagnosticLog, "writeApplicationFx">;
	readonly awaitIdleFx: (projectId?: string) => Effect.Effect<void, ProjectRepositoryError>;
	readonly sourceTransfers: Semaphore.Semaphore;
	readonly importResourcesFx: (
		request: StudioProjectTransport.ImportResourcesRequest,
	) => Effect.Effect<StudioResourceFiles.ImportResult, ProjectRepositoryError>;
	readonly notifyProjectChangedFn: (
		projectId: string,
		excludeClientId?: string,
		excludeGeneration?: string,
	) => void;
}
export const ProjectBackend = Context.Service<ProjectBackend>("ProjectBackend");
