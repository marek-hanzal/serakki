import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Searches complete catalogs in one published immutable Studio Project snapshot. */
export interface StudioProjectSearch {
	readonly searchItemsFn: (query: string) => ReadonlyArray<ItemSchema.Type>;
	readonly searchArtworkFn: (query: string) => ReadonlyArray<ProjectResourceSchema.Type>;
	readonly searchImagesFn: (query: string) => ReadonlyArray<ProjectResourceSchema.Type>;
	readonly searchResourcesFn: (
		type: ResourceTypeSchema.Type,
		query: string,
	) => ReadonlyArray<ProjectResourceSchema.Type>;
}
