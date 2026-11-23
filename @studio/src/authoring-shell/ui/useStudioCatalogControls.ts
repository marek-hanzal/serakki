import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";
import { useStudioSearchDraft } from "~studio/authoring-shell/ui/useStudioSearchDraft";

export namespace useStudioCatalogControls {
	export interface Props {
		readonly routeId: string;
		readonly projectId: string;
		readonly query: string;
	}

	export interface Output {
		readonly inputQuery: string;
		readonly changeQueryFn: (query: string) => void;
	}
}

/** Binds a catalog search box to its admitted query draft. */
export const useStudioCatalogControls = ({
	routeId,
	projectId,
	query,
}: useStudioCatalogControls.Props): useStudioCatalogControls.Output => {
	const { canActFn } = useStudioCatalogNavigation({
		routeId,
		projectId,
	});
	const draft = useStudioSearchDraft({
		routeId,
		projectId,
		query,
		canActFn,
	});
	return {
		inputQuery: draft.inputQuery,
		changeQueryFn: draft.changeFn,
	};
};
