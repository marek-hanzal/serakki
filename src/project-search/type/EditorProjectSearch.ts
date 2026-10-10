import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { Project } from "~/project-authoring/type/Project";

/** Searches complete catalogs in one published immutable Editor Project snapshot. */
export interface EditorProjectSearch {
	readonly searchItemsFn: (query: string) => ReadonlyArray<ItemSchema.Type>;
	readonly searchArtworkFn: (query: string) => ReadonlyArray<Project.Resource>;
	readonly searchImagesFn: (query: string) => ReadonlyArray<Project.Resource>;
	readonly searchResourcesFn: (
		type: ResourceTypeSchema.Type,
		query: string,
	) => ReadonlyArray<Project.Resource>;
}
