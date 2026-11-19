import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { useStudioCatalogNavigation } from "~studio/studio-entry/ui/useStudioCatalogNavigation";
import { useStudioSearchDraft } from "~studio/studio-entry/ui/useStudioSearchDraft";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import type { selectItemCollectionFn } from "~studio/item-authoring/fn/selectItemCollectionFn";

export namespace useStudioCatalogControls {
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
export const useStudioCatalogControls = ({
	routeId,
	projectId,
	query,
}: useStudioCatalogControls.Props): useStudioCatalogControls.Output => {
	const router = useRouter();
	const { enabled, replaceFn, canActFn } = useStudioCatalogNavigation({
		routeId,
		projectId,
	});
	const draft = useStudioSearchDraft({
		routeId,
		projectId,
		query,
		canActFn,
	});
	const changeSearchFn = useCallback(
		(change: useStudioCatalogControls.SearchChange) =>
			replaceFn(() =>
				router.buildLocation({
					to: ".",
					search: (current: Record<string, unknown>) => ({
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
