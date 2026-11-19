import type { z } from "zod";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { createArtworkUsageFilterFn } from "~studio/artwork-authoring/fn/createArtworkUsageFilterFn";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";

export namespace createArtworkSearchFn {
	export interface Props {
		readonly config: ProjectPayloadSchema.Type["config"];
		readonly filter: ArtworkCollectionFilterSchema.Type;
		readonly resources: ProjectPayloadSchema.Type["resources"];
	}
}

/** Ranks the complete Artwork catalog before applying the usage filter. */
export const createArtworkSearchFn = ({
	config,
	filter,
	resources,
}: createArtworkSearchFn.Props): ((
	query: string,
) => ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>) => {
	const matchesUsageFn = createArtworkUsageFilterFn(config, filter);
	const filteredResources = resources.filter((resource) => resource.type === "artwork");
	const searchFn = createFuzzySearchFn({
		candidates: filteredResources.map((resource) => ({
			terms: [
				resource.uid,
				resource.title,
				resource.type,
				"AVIF",
				"image",
			],
			value: resource,
		})),
	});
	return (query) => searchFn(query).filter(({ uid }) => matchesUsageFn(uid));
};
