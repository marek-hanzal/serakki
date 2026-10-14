import { Context, type Effect } from "effect";

import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { Project } from "~/project-authoring/type/Project";

export namespace EditorResourceFiles {
	export interface ImportProps {
		readonly files: ReadonlyArray<File>;
		readonly projectId: string;
		readonly type: ResourceTypeSchema.Type;
	}

	export interface ImportResult {
		readonly project: Project;
		readonly resourceUids: ReadonlyArray<string>;
	}
}

/** Selected source files cross the backend boundary through ordinary uploads. */
export interface EditorResourceFilesService {
	readonly replaceResourceFx?: (props: {
		readonly expectedRevision: number;
		readonly projectId: string;
		readonly resourceUid: string;
		readonly title: string;
		readonly type: "artwork" | "image";
		readonly file: File;
	}) => Effect.Effect<Project, ProjectRepositoryError>;
	readonly importResourcesFx: (
		props: EditorResourceFiles.ImportProps,
	) => Effect.Effect<EditorResourceFiles.ImportResult, ProjectRepositoryError>;
}

export class EditorResourceFiles extends Context.Service<
	EditorResourceFiles,
	EditorResourceFilesService
>()("EditorResourceFiles") {}
