import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRefreshPublicationSchema } from "~studio/project-authoring/schema/ProjectRefreshPublicationSchema";
import type { ProjectSnapshotRead } from "~studio/project-authoring/type/ProjectSnapshotRead";
import type { Effect } from "effect";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import type { ReadStudioBuildProps } from "~studio/studio-build/type/ReadStudioBuildProps";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export interface OwnedStudioProjectRepository
	extends ProjectRepository.Service,
		StudioBuildRepository.Service {
	/** O(1) unchanged reads; changed publications return a detached Project, including same-marker Refresh. */
	readonly readProjectSnapshotFx: (
		projectId: string,
		knownToken?: symbol,
		includeNotes?: boolean,
	) => Effect.Effect<ProjectSnapshotRead | null, ProjectRepositoryError>;
	/** Checks the current open publication and returns the token of the accepted write. */
	readonly writeProjectSnapshotFx: <Value, Failure, Requirements>(props: {
		readonly token: string;
		readonly readProjectIdFn: () => string | undefined;
		readonly writeFx: (
			project: ProjectPayloadSchema.Type,
		) => Effect.Effect<Value, Failure, Requirements>;
	}) => Effect.Effect<
		{
			readonly value: Value;
			readonly token: string;
		},
		Failure | ProjectRepositoryError,
		Requirements
	>;
	readonly dismissInvalidProjectFx: (
		root: string,
	) => Effect.Effect<void, ProjectRepositoryError, never>;
	readonly replaceResourceFx: (
		props: ProjectRepository.ReplaceResourceProps & {
			readonly admitWriteFn?: () => boolean;
		},
	) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
	readonly upsertResourceFilesFx: (props: {
		readonly expectedRevision?: number;
		readonly admitWriteFn?: () => boolean;
		readonly projectId: string;
		readonly resources: ReadonlyArray<{
			readonly uid: number;
			readonly type: ResourceTypeSchema.Type;
			readonly path: string;
			readonly size: number;
			readonly title: string;
		}>;
	}) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly readResourceLocationFx: (props: {
		readonly projectId: string;
		readonly resourceUid: number;
		readonly body?: "pack";
	}) => Effect.Effect<
		{
			readonly root: string;
			readonly path: string;
			readonly type: ResourceTypeSchema.Type;
			readonly version: string;
			/** Expected stat fingerprint for a canonical disk body. Staged bodies are immutable. */
			readonly fileVersion?: string;
		} | null,
		ProjectRepositoryError,
		never
	>;
	readonly withProjectBuildPathFx: <Value, Failure>(
		props: ReadStudioBuildProps,
		useFx: (path: string) => Effect.Effect<Value, Failure, never>,
	) => Effect.Effect<Value, ProjectRepositoryError | Failure, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
	readonly openProjectFx: (
		props: ProjectRepository.OpenProjectProps,
	) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly readProjectRootFx: (
		projectId: string,
	) => Effect.Effect<string | null, ProjectRepositoryError, never>;
	readonly refreshProjectFx: (
		projectId: string,
		options?: ProjectRepository.RefreshProjectOptions,
	) => Effect.Effect<ProjectRefreshPublicationSchema.Type, ProjectRepositoryError, never>;
}
