import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useProjectNotes } from "~/project-note/ui/useProjectNotes";
import { useMemo } from "react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~/authoring-session/ui/useStudioProjectSearch";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ArtworkCatalogFilterSchema } from "~/artwork-authoring/schema/ArtworkCatalogFilterSchema";

interface UseStudioArtworkLibraryProps {
	readonly filter: ArtworkCatalogFilterSchema.Type;
	readonly query: string;
}

interface UseStudioArtworkLibraryOutput {
	readonly empty: boolean;
	readonly notesLoading: boolean;
	readonly notesError?: unknown;
	readonly projectId: string;
	readonly resources: ReadonlyArray<ProjectResourceSchema.Type>;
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
	const usedResourceUids = useMemo(
		() =>
			filter === "unused"
				? new Set(
						readGameResourceUsagesFn(project.config).map(
							({ resourceUid }) => resourceUid,
						),
					)
				: undefined,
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
			rankedResources.filter(
				({ uid }) =>
					filter === "all" ||
					(filter === "unused" && !usedResourceUids?.has(uid)) ||
					(filter === "with-note" && notedResourceUids.has(uid)),
			),
		[
			rankedResources,
			filter,
			usedResourceUids,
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
