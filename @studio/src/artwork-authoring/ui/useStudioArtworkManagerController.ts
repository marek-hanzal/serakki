import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { match } from "ts-pattern";
import type { ChangeEventHandler, RefObject } from "react";

import { useStudioResourceImport } from "~studio/resource-authoring/ui/useStudioResourceImport";
import { useStudioArtworkLibrary } from "~studio/artwork-authoring/ui/useStudioArtworkLibrary";

import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";

export namespace useStudioArtworkManagerController {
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
		readonly resources: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
	}
}

export const useStudioArtworkManagerController = ({
	filter,
	query,
}: useStudioArtworkManagerController.Props): useStudioArtworkManagerController.Output => {
	const library = useStudioArtworkLibrary({
		filter,
		query,
	});
	const resourceImport = useStudioResourceImport({
		projectId: library.projectId,
		type: "artwork",
	});
	const catalogState = match({
		library,
		filter,
		query: query.trim(),
	})
		.returnType<useStudioArtworkManagerController.CatalogState | undefined>()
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
