import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { ProjectCatalogEntrySchema } from "~/project-authoring/schema/ProjectCatalogEntrySchema";
import type { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { ProjectPaths } from "./ProjectPaths";

/** Native catalog/path authority; authored state belongs only to the shared memory repository. */
export interface ProjectState {
	readonly catalog: ProjectCatalogEntrySchema.Type;
	readonly paths: ProjectPaths;
	/** Last confirmed media versions for this persistence target, never authored truth. */
	readonly persistedResources: Map<string, Pick<ProjectResourceSchema.Type, "type" | "version">>;
}

/** One operation's canonical snapshot with its native location. Never retained as another store. */
export interface LoadedProjectState
	extends ProjectState,
		createMemoryProjectRepositoryFx.Snapshot {}
