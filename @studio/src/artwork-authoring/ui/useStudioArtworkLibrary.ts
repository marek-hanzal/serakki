import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";
import { useMemo } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~studio/authoring-session/ui/useStudioProjectSearch";
import { createArtworkUsageFilterFn } from "~studio/artwork-authoring/fn/createArtworkUsageFilterFn";
import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";

interface UseStudioArtworkLibraryProps {
	readonly filter: ArtworkCatalogFilterSchema.Type;
	readonly query: string;
}

interface UseStudioArtworkLibraryOutput {
	readonly empty: boolean;
	readonly notesLoading: boolean;
	readonly notesError?: unknown;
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
	const notes = useProjectNotes(project.projectId);
	const notedResourceUids = useMemo(
		() => new Set(notes.notes.flatMap((note) => note.resourceUids)),
		[
			notes.notes,
		],
	);
	const matchesUsageFn = useMemo(
		() => createArtworkUsageFilterFn(project.config, filter === "with-note" ? "all" : filter),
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
		() =>
			rankedResources.filter(({ uid }) =>
				filter === "with-note" ? notedResourceUids.has(uid) : matchesUsageFn(uid),
			),
		[
			rankedResources,
			filter,
			matchesUsageFn,
			notedResourceUids,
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
		notesLoading: filter === "with-note" && notes.loading,
		notesError: filter === "with-note" ? notes.error : undefined,
		projectId: project.projectId,
		resources,
	};
};
