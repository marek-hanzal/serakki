import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { type ChangeEventHandler, type RefObject, useMemo } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorProjectSearch } from "~/authoring-session/ui/useEditorProjectSearch";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { useEditorResourceImport } from "~/resource-authoring/ui/useEditorResourceImport";
import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";

import { useProjectNotes } from "~/project-note/ui/useProjectNotes";

export namespace useEditorImageManagerController {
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
		readonly resources: ReadonlyArray<ProjectResourceSchema.Type>;
		readonly usedResourceUids: ReadonlySet<string>;
	}
}

/** Projects the canonical Image list and owns the gallery's import control. */
export const useEditorImageManagerController = ({
	filter,
	query,
}: useEditorImageManagerController.Props): useEditorImageManagerController.Output => {
	const project = useEditorProject();
	const search = useEditorProjectSearch();
	const notes = useProjectNotes(project.projectId);
	const resourceImport = useEditorResourceImport({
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
