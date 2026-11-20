import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdItemsItemUidDetailViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailViewFn"
		);
		return createLazyRoute("/_app/studio/$projectId/items/$itemUid/detail")(
			createStudioProjectIdItemsItemUidDetailViewFn(
				"/_app/studio/$projectId/items/$itemUid/detail",
			),
		);
	},
);
