import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";
import { useStudioSearchDraft } from "~studio/authoring-shell/ui/useStudioSearchDraft";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";

export namespace useStudioCatalogControls {
	export interface Props {
		readonly routeId: string;
		readonly projectId: string;
		readonly query: string;
	}

	export interface SearchChange {
		readonly filter?: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type;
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
