import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceReplacementSchema } from "~/project-authoring/schema/ProjectResourceReplacementSchema";
import { Context, type Effect } from "effect";

import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";

export namespace ProjectRepository {
	export interface RefreshProjectOptions {
		readonly allowProjectIdChange: boolean;
	}

	export interface CreateProjectProps {
		readonly version: VersionPartsSchema.Type;
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<ResourceSchema.Type>;
	}

	export interface OpenProjectProps {
		readonly root: string;
	}

	export interface UpsertItemProps {
		readonly expectedRevision?: number;
		readonly projectId: string;
		readonly item: ItemSchema.Type;
	}

	export interface DeleteItemProps {
		readonly projectId: string;
		readonly itemUid: string;
		readonly expectedRevision: number;
		readonly force: boolean;
	}

	export interface SaveResourceMetadataProps {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: string;
		readonly title: string;
	}

	export interface DeleteResourceProps {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: string;
	}

	export interface ReplaceConfigProps {
		readonly projectId: string;
		readonly expectedRevision: number;
		readonly config: GameConfigSchema.Type;
	}

	export interface ReplaceResourceProps {
		readonly resourceUid: string;
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resource: ProjectResourceReplacementSchema.Type;
	}

	export interface NoteKey {
		readonly projectId: string;
		readonly noteId: string;
	}

	export interface CreateNoteProps {
		readonly projectId: string;
		readonly content: string;
		readonly itemUids: ReadonlyArray<string>;
		readonly resourceUids: ReadonlyArray<string>;
	}

	export interface DeleteNoteProps extends NoteKey {
		readonly expectedUpdatedAtMs: number;
	}

	export interface UpdateNoteProps extends NoteKey {
		readonly content: string;
		readonly itemUids: ReadonlyArray<string>;
		readonly resourceUids: ReadonlyArray<string>;
		readonly expectedUpdatedAtMs: number;
	}
}

export interface ProjectRepositoryService {
	/** Joins every repository write admitted before this Effect acquires the write boundary. */
	readonly awaitIdleFx: Effect.Effect<void, ProjectRepositoryError, never>;
	readonly createProjectFx: (
		props: ProjectRepository.CreateProjectProps,
	) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly deleteProjectFx: (
		projectId: string,
	) => Effect.Effect<void, ProjectRepositoryError, never>;
	readonly createNoteFx: (
		props: ProjectRepository.CreateNoteProps,
	) => Effect.Effect<NoteSchema.Type, ProjectRepositoryError, never>;
	readonly deleteNoteFx: (
		props: ProjectRepository.DeleteNoteProps,
	) => Effect.Effect<void, ProjectRepositoryError, never>;
	readonly deleteItemFx: (
		props: ProjectRepository.DeleteItemProps,
	) => Effect.Effect<ProjectCommitPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly saveResourceMetadataFx: (
		props: ProjectRepository.SaveResourceMetadataProps,
	) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly deleteResourceFx: (
		props: ProjectRepository.DeleteResourceProps,
	) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly listProjectsFx: Effect.Effect<
		ReadonlyArray<ProjectCandidateSchema.Type>,
		ProjectRepositoryError,
		never
	>;
	readonly listNotesFx: (
		projectId: string,
	) => Effect.Effect<ReadonlyArray<NoteSchema.Type>, ProjectRepositoryError, never>;
	readonly readProjectFx: (
		projectId: string,
	) => Effect.Effect<ProjectPayloadSchema.Type | null, ProjectRepositoryError, never>;
	readonly replaceConfigFx: (
		props: ProjectRepository.ReplaceConfigProps,
	) => Effect.Effect<ProjectCommitPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly replaceResourceFx: (
		props: ProjectRepository.ReplaceResourceProps,
	) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly upsertItemFx: (
		props: ProjectRepository.UpsertItemProps,
	) => Effect.Effect<ProjectCommitPayloadSchema.Type, ProjectRepositoryError, never>;
	readonly updateNoteFx: (
		props: ProjectRepository.UpdateNoteProps,
	) => Effect.Effect<NoteSchema.Type, ProjectRepositoryError, never>;
}

/** Sole canonical persistence authority for editor projects. */
export class ProjectRepository extends Context.Service<
	ProjectRepository,
	ProjectRepositoryService
>()("EditorProjectRepository") {
	//
}
