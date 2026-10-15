import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ArtworkCollectionFilterSchema } from "~/artwork-authoring/schema/ArtworkCollectionFilterSchema";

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
}: createArtworkSearchFn.Props): ((query: string) => ReadonlyArray<ProjectResourceSchema.Type>) => {
	const usedResourceUids =
		filter === "unused"
			? new Set(readGameResourceUsagesFn(config).map(({ resourceUid }) => resourceUid))
			: undefined;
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
	return (query) => searchFn(query).filter(({ uid }) => !usedResourceUids?.has(uid));
};
