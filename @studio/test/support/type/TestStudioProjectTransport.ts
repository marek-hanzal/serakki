import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";

/** Current payload fixtures used by isolated authoring and renderer lifecycle tests. */
export namespace TestStudioProjectTransport {
	export interface RefreshProjectRequest {
		readonly projectId: string;
		readonly allowProjectIdChange: boolean;
	}

	export interface BuildVersion {
		readonly major: number;
		readonly minor: number;
		readonly suffix?: string;
	}

	export type ProjectCandidate =
		| {
				readonly type: "valid";
				readonly ownership: "external" | "managed";
				readonly project: ProjectDescriptorSchema.Type;
		  }
		| {
				readonly type: "invalid";
				readonly root: string;
				readonly title: string;
				readonly validationError: string;
		  };

	export interface Commit extends Project {
		readonly previousRevision: number;
	}

	export interface Resource {
		readonly title: string;
		readonly uid: IdSchema.Type;
		readonly type: "artwork" | "image" | "music" | "sfx" | "material";
		readonly size: number;
		readonly version: string;
	}

	export interface Project extends ProjectDescriptorSchema.Type {
		readonly revision: number;
		readonly config: unknown;
		readonly resources: ReadonlyArray<Resource>;
	}

	export type Build = StudioProjectBuildSchema.Type;

	export interface BuildRequest {
		readonly projectId: string;
		readonly reuseCurrent?: boolean;
	}

	export interface SaveBuildVersionRequest {
		readonly projectId: string;
		readonly version: BuildVersion;
	}

	export interface ImportResourcesResult {
		readonly project: Project;
		readonly resourceUids: ReadonlyArray<IdSchema.Type>;
	}

	export interface Note {
		readonly noteId: IdSchema.Type;
		readonly projectId: string;
		readonly content: string;
		readonly itemUids: ReadonlyArray<IdSchema.Type>;
		readonly resourceUids: ReadonlyArray<IdSchema.Type>;
		readonly createdAtMs: number;
		readonly updatedAtMs: number;
	}

	export interface CreateNoteRequest {
		readonly projectId: string;
		readonly content: string;
		readonly itemUids: ReadonlyArray<IdSchema.Type>;
		readonly resourceUids: ReadonlyArray<IdSchema.Type>;
	}

	export interface NoteKeyRequest {
		readonly projectId: string;
		readonly noteId: IdSchema.Type;
	}

	export interface DeleteNoteRequest extends NoteKeyRequest {
		readonly expectedUpdatedAtMs: number;
	}

	export interface UpdateNoteRequest extends DeleteNoteRequest {
		readonly content: string;
		readonly itemUids: ReadonlyArray<IdSchema.Type>;
		readonly resourceUids: ReadonlyArray<IdSchema.Type>;
	}

	export interface UpsertItemRequest {
		readonly expectedRevision?: number;
		readonly projectId: string;
		readonly item: unknown;
	}

	export interface DeleteItemRequest {
		readonly projectId: string;
		readonly itemUid: IdSchema.Type;
		readonly expectedRevision: number;
		readonly force: boolean;
	}

	export interface SaveResourceMetadataRequest {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: IdSchema.Type;
		readonly title: string;
	}

	export interface DeleteResourceRequest {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: IdSchema.Type;
	}

	export interface ReplaceConfigRequest {
		readonly projectId: string;
		readonly expectedRevision: number;
		readonly config: unknown;
	}

	export interface ReplaceResourceRequest {
		readonly resourceUid: IdSchema.Type;
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resource: unknown;
	}
}
