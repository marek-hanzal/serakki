import { createFileRoute, createLazyRoute } from "@tanstack/react-router";

interface ItemsRouteSearch {
	readonly query?: string;
}

export const Route = createFileRoute("/_app/studio/$projectId/items/list")({
	validateSearch: (search): ItemsRouteSearch => ({
		query:
			typeof search.query === "string" && search.query.length > 0 ? search.query : undefined,
	}),
}).lazy(async () => {
	const { StudioProjectIdItemsListView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdItemsListView"
	);
	return createLazyRoute("/_app/studio/$projectId/items/list")({
		component: StudioProjectIdItemsListView,
	});
});
