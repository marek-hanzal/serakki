import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn(
	"/editor-demo/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn"
	);
	return createLazyRoute(
		"/editor-demo/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
	)(
		createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn(
			"/editor-demo/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
		),
	);
});
