import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditorResourceOptimizationService } from "~/resource-authoring/service/EditorResourceOptimization";
import type { ProjectSnapshotRead } from "~/project-authoring/type/ProjectSnapshotRead";
import type { Effect } from "effect";

import type {
	ProjectRepository,
	ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { EditorBuildRepositoryService } from "~/editor-build/service/EditorBuildRepository";
import type { ReadEditorBuildProps } from "~/editor-build/service/EditorBuildRepository";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export interface OwnedEditorProjectRepository
	extends ProjectRepositoryService,
		EditorBuildRepositoryService,
		EditorResourceOptimizationService {
	/** O(1) unchanged reads; changed publications return a detached Project, including same-marker Refresh. */
	readonly readProjectSnapshotFx: (
		projectId: string,
		knownToken?: symbol,
	) => Effect.Effect<ProjectSnapshotRead | null, ProjectRepositoryError>;
	readonly dismissInvalidProjectFx: (
		root: string,
	) => Effect.Effect<void, ProjectRepositoryError, never>;
	readonly upsertResourceFilesFx: (props: {
		readonly expectedRevision?: number;
		readonly admitWriteFn?: () => boolean;
		readonly projectId: string;
		readonly resources: ReadonlyArray<{
			readonly uid: string;
			readonly type: ResourceTypeSchema.Type;
			readonly path: string;
			readonly size: number;
			readonly title: string;
		}>;
	}) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly readResourceLocationFx: (props: {
		readonly projectId: string;
		readonly resourceUid: string;
	}) => Effect.Effect<
		{
			readonly root: string;
			readonly path: string;
			readonly type: ResourceTypeSchema.Type;
			readonly version: string;
			readonly size: number;
		} | null,
		ProjectRepositoryError,
		never
	>;
	readonly withProjectBuildPathFx: <Value, Failure>(
		props: ReadEditorBuildProps,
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
	) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
}

/** Editor persistence may fail independently; gameplay must still boot. */
export type EditorProjectServiceOwnership =
	| {
			readonly type: "ready";
			readonly repository: OwnedEditorProjectRepository;
	  }
	| {
			readonly type: "unavailable";
			readonly message: string;
	  };
