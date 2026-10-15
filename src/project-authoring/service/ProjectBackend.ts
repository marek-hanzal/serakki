import { Context } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect, type Semaphore } from "effect";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
export interface ProjectBackend {
	readonly ownership: EditorProjectServiceOwnership;
	readonly diagnostics: Pick<DiagnosticLog, "writeApplicationFx">;
	readonly awaitIdleFx: Effect.Effect<void, ProjectRepositoryError>;
	readonly sourceTransfers: Semaphore.Semaphore;
	readonly importResourcesFx: (
		request: EditorProjectTransport.ImportResourcesRequest,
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
	readonly publishOptimizationProgressFn: (
		clientId: string,
		progress: EditorProjectTransport.OptimizeResourcesProgress,
		clientGeneration?: string,
	) => void;
}
export const ProjectBackend = Context.Service<ProjectBackend>("ProjectBackend");
