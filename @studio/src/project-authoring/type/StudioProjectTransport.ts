import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

/** Serializable backend envelopes and native source-transfer records; request/response inference comes directly from Start server functions. */
export namespace StudioProjectTransport {
	export interface Failure {
		readonly reason?: ProjectRepositoryError["reason"];
		readonly operation: ProjectRepositoryOperation;
		readonly message: string;
		readonly diagnostics?: GameDiagnosticsSchema.Type;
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

	export interface ImportResourcesFile {
		readonly name: string;
		readonly path: string;
	}

	export interface ImportResourcesRequest {
		readonly files: ReadonlyArray<ImportResourcesFile>;
		readonly projectId: string;
		readonly type: Exclude<ResourceTypeSchema.Type, "material">;
	}
}
