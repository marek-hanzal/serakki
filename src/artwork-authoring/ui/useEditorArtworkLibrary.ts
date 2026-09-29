import { useProjectNotes } from "~/project-note/ui/useProjectNotes";
import { useMemo } from "react";

import type { Project } from "~/project-authoring/type/Project";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { createArtworkSearchFn } from "~/artwork-authoring/fn/createArtworkSearchFn";
import type { ArtworkCatalogFilterSchema } from "~/artwork-authoring/schema/ArtworkCatalogFilterSchema";

const emptyResources = [] as const;

interface UseEditorArtworkLibraryProps {
	readonly filter: ArtworkCatalogFilterSchema.Type;
	readonly query: string;
}

interface UseEditorArtworkLibraryOutput {
	readonly empty: boolean;
	readonly notesLoading: boolean;
	readonly notesError?: unknown;
	readonly projectId: string;
	readonly projectRevision: number;
	readonly resources: ReadonlyArray<Project.Resource>;
}

/** Projects the canonical resource catalog through its usage and fuzzy-search filters. */
export const useEditorArtworkLibrary = ({
	filter,
	query,
}: UseEditorArtworkLibraryProps): UseEditorArtworkLibraryOutput => {
	const project = useEditorProject();
	const notes = useProjectNotes(project.projectId);
	const notedResourceUids = useMemo(
		() => new Set(notes.notes.flatMap((note) => note.resourceUids)),
		[
			notes.notes,
		],
	);
	// Notes affect only the with-note corpus, not the All/Unused search index.
	const candidates = useMemo(() => {
		if (filter !== "with-note") return project.resources;
		if (notedResourceUids.size === 0) return emptyResources;
		return project.resources.filter((resource) => notedResourceUids.has(resource.uid));
	}, [
		filter,
		project.resources,
		notedResourceUids,
	]);
	const searchFn = useMemo(
		() =>
			createArtworkSearchFn({
				config: project.config,
				filter: filter === "with-note" ? "all" : filter,
				resources: candidates,
			}),
		[
			project.config,
			filter,
			candidates,
		],
	);
	const resources = useMemo(
		() => searchFn(query),
		[
			searchFn,
			query,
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
		projectRevision: project.revision,
		resources,
	};
};
