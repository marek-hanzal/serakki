import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { match } from "ts-pattern";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { type ChangeEventHandler, type RefObject, useRef } from "react";

import { importEditorResourcesFx } from "~/resource-authoring/fx/importEditorResourcesFx";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { useEditorArtworkLibrary } from "~/artwork-authoring/ui/useEditorArtworkLibrary";

import type { ArtworkCatalogFilterSchema } from "~/artwork-authoring/schema/ArtworkCatalogFilterSchema";

export namespace useEditorArtworkManagerController {
	export type CatalogState = "empty" | "no-matches" | "unused-empty";
	export type Filter = ArtworkCatalogFilterSchema.Type;

	export interface Props {
		readonly filter: Filter;
		readonly query: string;
	}

	export interface Output {
		readonly catalogState?: CatalogState;
		readonly filesInputRef: RefObject<HTMLInputElement | null>;
		readonly importError?: unknown;
		readonly importPending: boolean;
		readonly notesLoading: boolean;
		readonly notesError?: unknown;
		readonly importedCount?: number;
		readonly onFilesChangeFn: ChangeEventHandler<HTMLInputElement>;
		readonly openFilesImportFn: () => void;
		readonly resources: ReadonlyArray<ProjectResourceSchema.Type>;
	}
}

const importEditorArtworkCommandAtom = RendererCommandRuntime.fn(
	(variables: Omit<importEditorResourcesFx.Props, "type">) =>
		importEditorResourcesFx({
			...variables,
			type: "artwork",
		}),
).pipe(Atom.withLabel("EditorArtworkImport"), Atom.setIdleTTL(0));

export const useEditorArtworkManagerController = ({
	filter,
	query,
}: useEditorArtworkManagerController.Props): useEditorArtworkManagerController.Output => {
	const library = useEditorArtworkLibrary({
		filter,
		query,
	});
	const filesInputRef = useRef<HTMLInputElement>(null);
	const result = useAtomValue(importEditorArtworkCommandAtom);
	const importResourcesFn = useAtomSet(importEditorArtworkCommandAtom);
	const importPending = result.waiting;
	const importError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(result));
	const importedCount =
		AsyncResult.isSuccess(result) && !importPending
			? result.value.resourceUids.length
			: undefined;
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
	const openFilesImportFn = () => {
		filesInputRef.current?.click();
	};
	const onFilesChangeFn: ChangeEventHandler<HTMLInputElement> = (event) => {
		const files = Array.from(event.currentTarget.files ?? []);
		event.currentTarget.value = "";
		if (files.length === 0) return;
		importResourcesFn({
			files,
			projectId: library.projectId,
		});
	};

	return {
		catalogState,
		filesInputRef,
		importError,
		importPending,
		notesLoading: library.notesLoading,
		notesError: library.notesError,
		importedCount,
		onFilesChangeFn,
		openFilesImportFn,
		resources: library.resources,
	};
};
