import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import type { ArtworkCatalogFilterSchema } from "~/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { useEditorCatalogNavigation } from "~/editor-entry/ui/useEditorCatalogNavigation";
import { useEditorSearchDraft } from "~/editor-entry/ui/useEditorSearchDraft";
import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import type { selectItemCollectionFn } from "~/item-authoring/fn/selectItemCollectionFn";

export namespace useEditorCatalogControls {
	export interface Props {
		readonly routeId: string;
		readonly projectId: string;
		readonly query: string;
	}

	export interface SearchChange {
		readonly filter?: ArtworkCatalogFilterSchema.Type | ImageCatalogFilterSchema.Type;
		readonly view?: selectItemCollectionFn.View;
	}

	export interface Output {
		readonly enabled: boolean;
		readonly inputQuery: string;
		readonly changeQueryFn: (query: string) => void;
		readonly changeSearchFn: (change: SearchChange) => void;
	}
}

/** Binds catalog controls to the existing query draft and admitted native search replacement. */
export const useEditorCatalogControls = ({
	routeId,
	projectId,
	query,
}: useEditorCatalogControls.Props): useEditorCatalogControls.Output => {
	const router = useRouter();
	const { enabled, replaceFn, canActFn } = useEditorCatalogNavigation({
		routeId,
		projectId,
	});
	const draft = useEditorSearchDraft({
		routeId,
		projectId,
		query,
		canActFn,
	});
	const changeSearchFn = useCallback(
		(change: useEditorCatalogControls.SearchChange) =>
			replaceFn(() =>
				router.buildLocation({
					to: ".",
					search: (current) => ({
						...current,
						...change,
					}),
				}),
			),
		[
			replaceFn,
			router,
		],
	);
	return {
		enabled,
		inputQuery: draft.inputQuery,
		changeQueryFn: draft.changeFn,
		changeSearchFn,
	};
};
