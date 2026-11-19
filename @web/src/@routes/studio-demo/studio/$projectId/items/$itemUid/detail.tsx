import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/items/$itemUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/items/$itemUid/detail")(
		createStudioProjectIdItemsItemUidDetailViewFn(
			"/studio-demo/studio/$projectId/items/$itemUid/detail",
		),
	);
});
