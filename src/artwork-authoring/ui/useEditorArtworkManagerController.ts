import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { match } from "ts-pattern";
import type { ChangeEventHandler, RefObject } from "react";

import { useEditorResourceImport } from "~/resource-authoring/ui/useEditorResourceImport";
import { useEditorArtworkLibrary } from "~/artwork-authoring/ui/useEditorArtworkLibrary";

import type { ArtworkCatalogFilterSchema } from "~/artwork-authoring/schema/ArtworkCatalogFilterSchema";

export namespace useEditorArtworkManagerController {
	export type CatalogState = "empty" | "no-matches" | "unused-empty";

	export interface Props {
		readonly filter: ArtworkCatalogFilterSchema.Type;
		readonly query: string;
	}

	export interface Output {
		readonly catalogState?: CatalogState;
		readonly filesInputRef: RefObject<HTMLInputElement | null>;
		readonly importError?: unknown;
		readonly importDisabled: boolean;
		readonly importPending: boolean;
		readonly notesLoading: boolean;
		readonly notesError?: unknown;
		readonly importedCount?: number;
		readonly onFilesChangeFn: ChangeEventHandler<HTMLInputElement>;
		readonly openFilesImportFn: () => void;
		readonly resources: ReadonlyArray<ProjectResourceSchema.Type>;
	}
}

export const useEditorArtworkManagerController = ({
	filter,
	query,
}: useEditorArtworkManagerController.Props): useEditorArtworkManagerController.Output => {
	const library = useEditorArtworkLibrary({
		filter,
		query,
	});
	const resourceImport = useEditorResourceImport({
		projectId: library.projectId,
		type: "artwork",
	});
	const catalogState = match({
		library,
		filter,
		query: query.trim(),
	})
		.returnType<useEditorArtworkManagerController.CatalogState | undefined>()
		.with(
			{
				library: {
					empty: true,
				},
			},
			() => "empty",
		)
		.when(
			({ library }) =>
				library.notesLoading ||
				library.notesError !== undefined ||
				library.resources.length > 0,
			() => undefined,
		)
		.with(
			{
				filter: "unused",
				query: "",
			},
			() => "unused-empty",
		)
		.otherwise(() => "no-matches");

	return {
		catalogState,
		filesInputRef: resourceImport.filesInputRef,
		importError: resourceImport.importError,
		importPending: resourceImport.importPending,
		importDisabled: resourceImport.importDisabled,
		notesLoading: library.notesLoading,
		notesError: library.notesError,
		importedCount: resourceImport.importedCount,
		onFilesChangeFn: resourceImport.onFilesChangeFn,
		openFilesImportFn: resourceImport.openFilesImportFn,
		resources: library.resources,
	};
};
