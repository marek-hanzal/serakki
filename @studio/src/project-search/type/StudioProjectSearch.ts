import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Searches complete catalogs in one published immutable Studio Project snapshot. */
export interface StudioProjectSearch {
	readonly searchItemsFn: (query: string) => ReadonlyArray<ItemSchema.Type>;
	readonly searchArtworkFn: (
		query: string,
	) => ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
	readonly searchImagesFn: (
		query: string,
	) => ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
	readonly searchResourcesFn: (
		type: ResourceTypeSchema.Type,
		query: string,
	) => ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
}
