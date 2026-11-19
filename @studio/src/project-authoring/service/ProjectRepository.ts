import type { ProjectPersistenceStatusSchema } from "~studio/project-authoring/schema/ProjectPersistenceStatusSchema";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { type Effect } from "effect";
import type { ProjectCreationSchema } from "~studio/project-authoring/schema/ProjectCreationSchema";
import type { ProjectCommitPayloadSchema } from "~studio/project-authoring/schema/ProjectCommitPayloadSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceReplacementSchema";
import { Context } from "effect";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export namespace ProjectRepository {
	export interface RefreshProjectOptions {
		readonly allowProjectIdChange: boolean;
	}

	export interface OpenProjectProps {
		readonly root: string;
	}

	export interface UpsertItemProps {
		/** New-item admission must not reinterpret a random collision as an edit. */
		readonly createOnly?: boolean;
		readonly expectedRevision?: number;
		readonly projectId: string;
		readonly item: ItemSchema.Type;
	}

	export interface DeleteItemProps {
		readonly projectId: string;
		readonly itemUid: number;
		readonly expectedRevision: number;
		readonly force: boolean;
	}

	export interface SaveResourceMetadataProps {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: number;
		readonly title: string;
	}

	export interface DeleteResourceProps {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: number;
	}

	export interface DeleteResourcesProps {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUids: readonly number[];
	}

	export interface OptimizeResourceProps {
		readonly projectId: string;
		readonly resourceUid: number;
		readonly expectedVersion: string;
	}

	export interface ReplaceConfigProps {
		readonly projectId: string;
		readonly expectedRevision: number;
		readonly config: GameConfigSchema.Type;
	}

	export interface ReplaceResourceProps {
		readonly resourceUid: number;
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resource: ProjectResourceReplacementSchema.Type;
	}

	export interface NoteKey {
		readonly projectId: string;
		readonly noteId: number;
	}

	export interface CreateNoteProps {
		readonly projectId: string;
		readonly content: string;
		readonly itemUids: ReadonlyArray<number>;
		readonly resourceUids: ReadonlyArray<number>;
	}

	export interface DeleteNoteProps extends NoteKey {
		readonly expectedUpdatedAtMs: number;
	}

	export interface UpdateNoteProps extends NoteKey {
		readonly content: string;
		readonly itemUids: ReadonlyArray<number>;
		readonly resourceUids: ReadonlyArray<number>;
		readonly expectedUpdatedAtMs: number;
	}
}

/** Sole canonical state and mutation authority for Studio projects. */
export class ProjectRepository extends Context.Service<
	ProjectRepository,
	ProjectRepository.Service
>()("StudioProjectRepository") {
	//
}

export namespace ProjectRepository {
	export interface Service {
		/** Joins every repository write admitted before this Effect acquires the write boundary. */
		readonly awaitIdleFx: Effect.Effect<void, ProjectRepositoryError, never>;
		/** Settles accepted writes for the selected project before a project-local action. */
		readonly awaitProjectIdleFx: (
			projectId: string,
		) => Effect.Effect<void, ProjectRepositoryError, never>;
		readonly createProjectFx: (
			props: ProjectCreationSchema.Type,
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
		readonly deleteResourcesFx: (
			props: ProjectRepository.DeleteResourcesProps,
		) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError, never>;
		readonly optimizeResourceFx?: (
			props: ProjectRepository.OptimizeResourceProps,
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
		/** Reads the host's autosave state without waiting for, or accessing, its storage target. */
		readonly readPersistenceStatusFx?: (
			projectId: string,
		) => Effect.Effect<
			ProjectPersistenceStatusSchema.Type | null,
			ProjectRepositoryError,
			never
		>;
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
}
