import { Context, type Effect } from "effect";

import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { Project } from "~/project-authoring/type/Project";

export namespace EditorResourceFiles {
	export interface ImportProps {
		readonly files: ReadonlyArray<File>;
		readonly projectId: string;
		readonly source: "files" | "serapack";
		readonly type: ResourceTypeSchema.Type;
	}

	export interface ImportResult {
		readonly project: Project;
		readonly resourceUids: ReadonlyArray<string>;
	}
}

/** Selected source files cross the host boundary; resource bodies stay outside renderer IPC. */
export interface EditorResourceFilesService {
	readonly importResourcesFx: (
		props: EditorResourceFiles.ImportProps,
	) => Effect.Effect<EditorResourceFiles.ImportResult, ProjectRepositoryError>;
	readonly readSourcePathFx: (file: File) => Effect.Effect<string, ProjectRepositoryError>;
}

export class EditorResourceFiles extends Context.Service<
	EditorResourceFiles,
	EditorResourceFilesService
>()("EditorResourceFiles") {}
