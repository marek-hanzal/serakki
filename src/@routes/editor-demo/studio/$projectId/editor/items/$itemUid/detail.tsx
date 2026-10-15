import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/editor/items/$itemUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdEditorItemsItemUidDetailViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/editor/items/$itemUid/detail")(
		createStudioProjectIdEditorItemsItemUidDetailViewFn(
			"/editor-demo/studio/$projectId/editor/items/$itemUid/detail",
		),
	);
});
