import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/detail")({}).lazy(
	async () => {
		const { StudioProjectIdItemsItemUidDetailView } = await import(
			"~studio/studio-entry/ui/StudioProjectIdItemsItemUidDetailView"
		);
		return createLazyRoute("/_app/studio/$projectId/items/$itemUid/detail")({
			component: StudioProjectIdItemsItemUidDetailView,
		});
	},
);
