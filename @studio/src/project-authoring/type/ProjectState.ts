import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { ProjectCatalogEntrySchema } from "~studio/project-authoring/schema/ProjectCatalogEntrySchema";
import type { ProjectPaths } from "~studio/project-authoring/type/ProjectPaths";

/** Native catalog/path authority; authored state belongs only to the shared memory repository. */
export interface ProjectState {
	readonly catalog: ProjectCatalogEntrySchema.Type;
	readonly paths: ProjectPaths;
	/** Last confirmed media versions for this persistence target, never authored truth. */
	readonly persistedResources: Map<
		number,
		Pick<ResourceProjectionSchema.Type, "type" | "version"> & {
			readonly packVersion?: string;
		}
	>;
}
