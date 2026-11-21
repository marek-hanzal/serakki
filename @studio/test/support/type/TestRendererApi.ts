import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import type { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import type { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import type { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import type { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import type { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";

/** The preload contract plus synthetic callbacks that stand in for the HTTP backend in isolated scenarios. */
export namespace TestRendererApi {
	type CallFn<Request, Value> = (
		request: Request,
	) => Promise<StudioProjectTransport.Result<Value>>;
	/** Payloads as the backend publishes them, before the renderer parses them. */
	type Project = ReturnType<typeof serializeProjectFn<ProjectPayloadSchema.Type>>;
	type Commit = ReturnType<typeof serializeProjectFn<ProjectCommitPayloadSchema.Type>>;

	export interface Api extends SerakkiElectronApi.Api {
		readonly file: {
			readonly readPathFn: (file: File) => string;
		};
		readonly studio: SerakkiElectronApi.Api["studio"] & {
			readonly statusFn: () => Promise<StudioProjectHost.ServiceStatus>;
			readonly awaitIdleFn: (
				projectId?: string,
			) => Promise<StudioProjectTransport.Result<void>>;
			readonly saveBuildVersionFn: CallFn<
				Parameters<StudioBuildRepository.Service["saveBuildVersionFx"]>[0],
				VersionPartsSchema.Type
			>;
			readonly buildProjectFn: CallFn<
				Parameters<StudioBuildRepository.Service["buildProjectFx"]>[0],
				StudioProjectBuildSchema.Type
			>;
			readonly createProjectFn: CallFn<string, Project>;
			readonly deleteProjectFn: CallFn<string, void>;
			readonly deleteItemFn: CallFn<ProjectRepository.DeleteItemProps, Commit>;
			readonly saveResourceMetadataFn: CallFn<
				ProjectRepository.SaveResourceMetadataProps,
				Project
			>;
			readonly deleteResourcesFn: CallFn<ProjectRepository.DeleteResourcesProps, Project>;
			readonly importResourcesFn: CallFn<
				StudioProjectTransport.ImportResourcesRequest,
				Omit<StudioResourceFiles.ImportResult, "project"> & {
					readonly project: Project;
				}
			>;
			readonly listProjectsFn: () => Promise<
				StudioProjectTransport.Result<ReadonlyArray<ProjectCandidateSchema.Type>>
			>;
			readonly dismissInvalidProjectFn: CallFn<string, void>;
			readonly readProjectFn: CallFn<string, Project | null>;
			readonly refreshProjectFn: CallFn<
				ProjectRepository.RefreshProjectOptions & {
					readonly projectId: string;
				},
				Project
			>;
			readonly onProjectChangedFn: (listenerFn: (projectId: string) => void) => () => void;
			readonly replaceConfigFn: CallFn<ProjectRepository.ReplaceConfigProps, Commit>;
			readonly replaceResourceFn: CallFn<ProjectRepository.ReplaceResourceProps, Project>;
			readonly upsertItemFn: CallFn<ProjectRepository.UpsertItemProps, Commit>;
		};
		readonly studioMcp: {
			readonly setProjectContextFn: (projectId: string) => Promise<void>;
			readonly clearProjectContextFn: (projectId: string) => Promise<void>;
		};
		readonly diagnostics: SerakkiElectronApi.Api["diagnostics"] & {
			readonly writeFn: (record: DiagnosticRecordSchema.Type) => Promise<void>;
			readonly writeApplicationFn: (record: ApplicationLogRecordSchema.Type) => Promise<void>;
		};
	}
}
