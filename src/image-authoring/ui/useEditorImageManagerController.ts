import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { type ChangeEventHandler, type RefObject, useMemo, useRef } from "react";

import { useEditorProject, useEditorProjectSearch } from "~/authoring-session/ui/useEditorProject";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { importEditorImagesAtom } from "~/image-authoring/atom/importEditorImagesAtom";
import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";

import { useProjectNotes } from "~/project-note/ui/useProjectNotes";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useEditorImageManagerController {
	export interface Props {
		readonly filter: ImageCatalogFilterSchema.Type;
		readonly query: string;
	}

	export interface Output {
		readonly empty: boolean;
		readonly fileInputRef: RefObject<HTMLInputElement | null>;
		readonly importError?: unknown;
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
	const fileInputRef = useRef<HTMLInputElement>(null);
	const result = useAtomValue(importEditorImagesAtom);
	const importImagesFn = useAtomSet(importEditorImagesAtom);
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
	const onFilesChangeFn: ChangeEventHandler<HTMLInputElement> = (event) => {
		const files = Array.from(event.currentTarget.files ?? []);
		event.currentTarget.value = "";
		if (files.length === 0) return;
		importImagesFn({
			files,
			projectId: project.projectId,
		});
	};

	return {
		empty: !project.resources.some(({ type }) => type === "image"),
		fileInputRef,
		importError: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		importedCount:
			AsyncResult.isSuccess(result) && !result.waiting
				? result.value.resourceUids.length
				: undefined,
		importPending: result.waiting,
		notesError: filter === "with-note" ? notes.error : undefined,
		notesLoading: filter === "with-note" && notes.loading,
		onFilesChangeFn,
		openImportFn: () => fileInputRef.current?.click(),
		resources,
		usedResourceUids,
	};
};
