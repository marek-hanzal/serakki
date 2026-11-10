import { Context } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect, type Semaphore } from "effect";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { StudioProjectServiceOwnership } from "~/project-authoring/service/StudioProjectServiceOwnership";
import type { StudioProjectTransport } from "~/project-authoring/type/StudioProjectTransport";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
export interface ProjectBackend {
	readonly ownership: StudioProjectServiceOwnership;
	readonly diagnostics: Pick<DiagnosticLog, "writeApplicationFx">;
	readonly awaitIdleFx: (projectId?: string) => Effect.Effect<void, ProjectRepositoryError>;
	readonly sourceTransfers: Semaphore.Semaphore;
	readonly importResourcesFx: (
		request: StudioProjectTransport.ImportResourcesRequest,
	) => Effect.Effect<
		{
			readonly project: ProjectPayloadSchema.Type;
			readonly resourceUids: ReadonlyArray<string>;
		},
		ProjectRepositoryError
	>;
	readonly notifyProjectChangedFn: (
		projectId: string,
		excludeClientId?: string,
		excludeGeneration?: string,
	) => void;
}
export const ProjectBackend = Context.Service<ProjectBackend>("ProjectBackend");
