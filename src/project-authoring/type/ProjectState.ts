import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { ProjectCatalogEntrySchema } from "~/project-authoring/schema/ProjectCatalogEntrySchema";
import type { ProjectPaths } from "~/project-authoring/type/ProjectPaths";

/** Native catalog/path authority; authored state belongs only to the shared memory repository. */
export interface ProjectState {
	readonly catalog: ProjectCatalogEntrySchema.Type;
	readonly paths: ProjectPaths;
	/** Last confirmed media versions for this persistence target, never authored truth. */
	readonly persistedResources: Map<
		string,
		Pick<ProjectResourceSchema.Type, "type" | "version"> & {
			readonly packVersion?: string;
		}
	>;
}
