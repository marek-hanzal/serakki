import type { z } from "zod";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { type ChangeEventHandler, type RefObject, useMemo } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~studio/authoring-session/ui/useStudioProjectSearch";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { useStudioResourceImport } from "~studio/resource-authoring/ui/useStudioResourceImport";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";

import { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";

export namespace useStudioImageManagerController {
	export interface Props {
		readonly filter: ImageCatalogFilterSchema.Type;
		readonly query: string;
	}

	export interface Output {
		readonly empty: boolean;
		readonly fileInputRef: RefObject<HTMLInputElement | null>;
		readonly importError?: unknown;
		readonly importDisabled: boolean;
		readonly importedCount?: number;
		readonly importPending: boolean;
		readonly notesError?: unknown;
		readonly notesLoading: boolean;
		readonly onFilesChangeFn: ChangeEventHandler<HTMLInputElement>;
		readonly openImportFn: () => void;
		readonly resources: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
		readonly usedResourceUids: ReadonlySet<IdSchema.Type>;
	}
}

/** Projects the canonical Image list and owns the gallery's import control. */
export const useStudioImageManagerController = ({
	filter,
	query,
}: useStudioImageManagerController.Props): useStudioImageManagerController.Output => {
	const project = useStudioProject();
	const search = useStudioProjectSearch();
	const notes = useProjectNotes(project.projectId);
	const resourceImport = useStudioResourceImport({
		projectId: project.projectId,
		type: "image",
	});
	const usedResourceUids = useMemo(
		() =>
			new Set(
				readGameResourceUsagesFn(project.config)
					.filter(({ resourceType }) => resourceType === "image")
					.map(({ resourceUid }) => resourceUid),
			),
		[
			project.config,
		],
	);
	const notedResourceUids = useMemo(
		() => new Set(notes.notes.flatMap((note) => note.resourceUids)),
		[
			notes.notes,
		],
	);
	const rankedResources = useMemo(
		() => search.searchImagesFn(query),
		[
			search,
			query,
		],
	);
	const resources = useMemo(() => {
		return rankedResources.filter(
			(resource) =>
				filter === "all" ||
				(filter === "unused" && !usedResourceUids.has(resource.uid)) ||
				(filter === "with-note" && notedResourceUids.has(resource.uid)),
		);
	}, [
		filter,
		notedResourceUids,
		rankedResources,
		usedResourceUids,
	]);

	return {
		empty: !project.resources.some(({ type }) => type === "image"),
		fileInputRef: resourceImport.filesInputRef,
		importError: resourceImport.importError,
		importedCount: resourceImport.importedCount,
		importPending: resourceImport.importPending,
		importDisabled: resourceImport.importDisabled,
		notesError: filter === "with-note" ? notes.error : undefined,
		notesLoading: filter === "with-note" && notes.loading,
		onFilesChangeFn: resourceImport.onFilesChangeFn,
		openImportFn: resourceImport.openFilesImportFn,
		resources,
		usedResourceUids,
	};
};
