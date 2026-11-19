import { Effect } from "effect";
import { ProjectCatalogEntrySchema } from "~studio/project-authoring/schema/ProjectCatalogEntrySchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

export interface ProjectCatalog {
	readonly addFx: (
		entry: ProjectCatalogEntrySchema.Type,
	) => Effect.Effect<void, ProjectRepositoryError, never>;
	readonly dismissFx: (root: string) => Effect.Effect<void, ProjectRepositoryError, never>;
	readonly listFn: () => ReadonlyArray<ProjectCatalogEntrySchema.Type>;
	readonly removeFx: (root: string) => Effect.Effect<void, ProjectRepositoryError, never>;
}
