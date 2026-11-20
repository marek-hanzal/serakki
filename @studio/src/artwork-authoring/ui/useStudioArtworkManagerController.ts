import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { match } from "ts-pattern";
import type { ChangeEventHandler, RefObject } from "react";

import { useStudioResourceImport } from "~studio/resource-authoring/ui/useStudioResourceImport";
import { useStudioArtworkLibrary } from "~studio/artwork-authoring/ui/useStudioArtworkLibrary";

import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";

export namespace useStudioArtworkManagerController {
	export type CatalogState = "empty" | "no-matches" | "unused-empty";

	export interface Props {
		readonly filter: ArtworkCollectionFilterSchema.Type;
		readonly query: string;
	}

	export interface Output {
		readonly catalogState?: CatalogState;
		readonly filesInputRef: RefObject<HTMLInputElement | null>;
		readonly importError?: unknown;
		readonly importDisabled: boolean;
		readonly importPending: boolean;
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
		.when(({ library }) => library.resources.length > 0, () => undefined)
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
		importedCount: resourceImport.importedCount,
		onFilesChangeFn: resourceImport.onFilesChangeFn,
		openFilesImportFn: resourceImport.openFilesImportFn,
		resources: library.resources,
	};
};
