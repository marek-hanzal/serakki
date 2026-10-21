import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/items/$itemUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdItemsItemUidDetailViewFn } = await import(
			"~/studio-entry/ui/createStudioProjectIdItemsItemUidDetailViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/items/$itemUid/detail")(
			createStudioProjectIdItemsItemUidDetailViewFn(
				"/my/studio/$projectId/items/$itemUid/detail",
			),
		);
	},
);
