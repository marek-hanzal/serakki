import { type ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Context, type Effect } from "effect";
import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { type ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
export namespace StudioResourceFiles {
	export interface ImportProps {
		readonly files: ReadonlyArray<File>;
		readonly projectId: string;
		readonly type: Exclude<ResourceTypeSchema.Type, "material">;
	}

	export interface ImportResult {
		readonly project: ProjectPayloadSchema.Type;
		readonly resourceUids: ReadonlyArray<number>;
	}
}

/** Host-selected preparation admits source files through the canonical project repository. */
export namespace StudioResourceFiles {
	export interface Service {
		readonly replaceResourceFx: (props: {
			readonly expectedRevision: number;
			readonly projectId: string;
			readonly resourceUid: number;
			readonly title: string;
			readonly type: "artwork" | "image";
			readonly file: File;
		}) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
		readonly importResourcesFx: (
			props: StudioResourceFiles.ImportProps,
		) => Effect.Effect<StudioResourceFiles.ImportResult, ProjectRepositoryError>;
	}
}

export class StudioResourceFiles extends Context.Service<
	StudioResourceFiles,
	StudioResourceFiles.Service
>()("StudioResourceFiles") {}
