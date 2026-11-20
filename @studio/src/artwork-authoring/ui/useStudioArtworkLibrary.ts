import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { useMemo } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~studio/authoring-session/ui/useStudioProjectSearch";
import { createArtworkUsageFilterFn } from "~studio/artwork-authoring/fn/createArtworkUsageFilterFn";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";

interface UseStudioArtworkLibraryProps {
	readonly filter: ArtworkCollectionFilterSchema.Type;
	readonly query: string;
}

interface UseStudioArtworkLibraryOutput {
	readonly empty: boolean;
	readonly projectId: string;
	readonly resources: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
}

/** Projects the canonical resource catalog through its usage and fuzzy-search filters. */
export const useStudioArtworkLibrary = ({
	filter,
	query,
}: UseStudioArtworkLibraryProps): UseStudioArtworkLibraryOutput => {
	const project = useStudioProject();
	const search = useStudioProjectSearch();
	const matchesUsageFn = useMemo(
		() => createArtworkUsageFilterFn(project.config, filter),
		[
			project.config,
			filter,
		],
	);
	const rankedResources = useMemo(
		() => search.searchArtworkFn(query),
		[
			search,
			query,
		],
	);
	const resources = useMemo(
		() => rankedResources.filter(({ uid }) => matchesUsageFn(uid)),
		[
			rankedResources,
			matchesUsageFn,
		],
	);
	const empty = useMemo(
		() => !project.resources.some(({ type }) => type === "artwork"),
		[
			project.resources,
		],
	);

	return {
		empty,
		projectId: project.projectId,
		resources,
	};
};
