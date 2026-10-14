import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";

/** Current payload fixtures used by isolated authoring and renderer lifecycle tests. */
export namespace TestEditorProjectTransport {
	export interface RefreshProjectRequest {
		readonly projectId: string;
		readonly allowProjectIdChange: boolean;
	}

	export interface BuildVersion {
		readonly major: number;
		readonly minor: number;
		readonly suffix?: string;
	}

	export type ServiceStatus =
		| {
				readonly type: "ready";
		  }
		| {
				readonly type: "unavailable";
				readonly message: string;
		  };

	export type ProjectCandidate =
		| {
				readonly type: "valid";
				readonly ownership: "external" | "managed";
				readonly project: EditorProjectTransport.Descriptor;
		  }
		| {
				readonly type: "invalid";
				readonly root: string;
				readonly title: string;
				readonly validationError: string;
		  };

	export interface Commit extends EditorProjectTransport.Descriptor {
		readonly previousRevision: number;
		readonly revision: number;
		readonly config: unknown;
	}

	export interface Resource {
		readonly title: string;
		readonly uid: string;
		readonly type: "artwork" | "image" | "music" | "sfx";
		readonly size: number;
		readonly version: string;
	}

	export interface Project extends EditorProjectTransport.Descriptor {
		readonly revision: number;
		readonly config: unknown;
		readonly resources: ReadonlyArray<Resource>;
	}

	export interface Build {
		readonly version: string;
		readonly projectId: string;
		readonly revision: number;
		readonly contentHash: string;
		readonly size: number;
		readonly diagnostics: ReadonlyArray<unknown>;
	}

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
		readonly resourceUids: ReadonlyArray<string>;
	}

	export interface Note {
		readonly noteId: string;
		readonly projectId: string;
		readonly content: string;
		readonly itemUids: ReadonlyArray<string>;
		readonly resourceUids: ReadonlyArray<string>;
		readonly createdAtMs: number;
		readonly updatedAtMs: number;
	}

	export interface CreateNoteRequest {
		readonly projectId: string;
		readonly content: string;
		readonly itemUids: ReadonlyArray<string>;
		readonly resourceUids: ReadonlyArray<string>;
	}

	export interface NoteKeyRequest {
		readonly projectId: string;
		readonly noteId: string;
	}

	export interface DeleteNoteRequest extends NoteKeyRequest {
		readonly expectedUpdatedAtMs: number;
	}

	export interface UpdateNoteRequest extends DeleteNoteRequest {
		readonly content: string;
		readonly itemUids: ReadonlyArray<string>;
		readonly resourceUids: ReadonlyArray<string>;
	}

	export interface UpsertItemRequest {
		readonly expectedRevision?: number;
		readonly projectId: string;
		readonly item: unknown;
	}

	export interface DeleteItemRequest {
		readonly projectId: string;
		readonly itemUid: string;
		readonly expectedRevision: number;
		readonly force: boolean;
	}

	export interface SaveResourceMetadataRequest {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: string;
		readonly title: string;
	}

	export interface DeleteResourceRequest {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: string;
	}

	export interface ReplaceConfigRequest {
		readonly projectId: string;
		readonly expectedRevision: number;
		readonly config: unknown;
	}

	export interface ReplaceResourceRequest {
		readonly resourceUid: string;
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resource: unknown;
	}

	export interface OptimizeResourcesRequest {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUids: ReadonlyArray<string>;
		readonly type: "sfx";
	}

	export interface OptimizeResourcesResult {
		readonly optimizedResourceCount: number;
		readonly originalBytes: number;
		readonly optimizedBytes: number;
		readonly processedResourceCount: number;
		readonly project: Project;
	}
}
