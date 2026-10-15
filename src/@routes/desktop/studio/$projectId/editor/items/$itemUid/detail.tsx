import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/editor/items/$itemUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdEditorItemsItemUidDetailViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/editor/items/$itemUid/detail")(
		createStudioProjectIdEditorItemsItemUidDetailViewFn(
			"/desktop/studio/$projectId/editor/items/$itemUid/detail",
		),
	);
});
