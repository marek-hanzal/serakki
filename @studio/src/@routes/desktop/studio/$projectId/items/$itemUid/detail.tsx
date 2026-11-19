import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/items/$itemUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdItemsItemUidDetailViewFn } = await import(
			"~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailViewFn"
		);
		return createLazyRoute("/desktop/studio/$projectId/items/$itemUid/detail")(
			createStudioProjectIdItemsItemUidDetailViewFn(
				"/desktop/studio/$projectId/items/$itemUid/detail",
			),
		);
	},
);
