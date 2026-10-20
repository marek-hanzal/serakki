import { type ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Context, type Effect } from "effect";
import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { type ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
export namespace EditorResourceFiles {
	export interface ImportProps {
		readonly files: ReadonlyArray<File>;
		readonly projectId: string;
		readonly type: ResourceTypeSchema.Type;
	}

	export interface ImportResult {
		readonly project: ProjectPayloadSchema.Type;
		readonly resourceUids: ReadonlyArray<string>;
	}
}

/** Host-selected preparation admits source files through the canonical project repository. */
export namespace EditorResourceFiles {
	export interface Service {
		readonly types: readonly ResourceTypeSchema.Type[];
		readonly replaceResourceFx?: (props: {
			readonly expectedRevision: number;
			readonly projectId: string;
			readonly resourceUid: string;
			readonly title: string;
			readonly type: "artwork" | "image";
			readonly file: File;
		}) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
		readonly importResourcesFx: (
			props: EditorResourceFiles.ImportProps,
		) => Effect.Effect<EditorResourceFiles.ImportResult, ProjectRepositoryError>;
	}
}

export class EditorResourceFiles extends Context.Service<
	EditorResourceFiles,
	EditorResourceFiles.Service
>()("EditorResourceFiles") {}
