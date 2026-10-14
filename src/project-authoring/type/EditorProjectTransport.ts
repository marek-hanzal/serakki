import type { ProjectRepositoryOperation } from "~/project-authoring/error/ProjectRepositoryError";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

/** Serializable backend envelopes and native source-transfer records; HTTP request/response types come from Hono. */
export namespace EditorProjectTransport {
	export interface Failure {
		readonly reason?: "revision-conflict";
		readonly operation: ProjectRepositoryOperation;
		readonly message: string;
		readonly diagnostics?: Array<unknown>;
	}

	export type Result<Value> =
		| {
				readonly type: "success";
				readonly value: Value;
		  }
		| {
				readonly type: "failure";
				readonly error: Failure;
		  };

	export interface Descriptor {
		readonly projectId: string;
		readonly title: string;
		readonly version: VersionPartsSchema.Type;
		readonly createdAtMs: number;
		readonly updatedAtMs: number;
	}

	export interface ReadBuildRequest {
		readonly contentHash: string;
		readonly expectedRevision: number;
		readonly projectId: string;
	}

	export interface ImportResourcesFile {
		readonly name: string;
		readonly path: string;
	}

	export interface ImportResourcesRequest {
		readonly files: ReadonlyArray<ImportResourcesFile>;
		readonly projectId: string;
		readonly type: ResourceTypeSchema.Type;
	}

	export interface OptimizeResourcesProgress {
		readonly completedResourceCount: number;
		readonly expectedRevision: number;
		readonly phase: "optimizing" | "saving";
		readonly projectId: string;
		readonly totalResourceCount: number;
	}
}
