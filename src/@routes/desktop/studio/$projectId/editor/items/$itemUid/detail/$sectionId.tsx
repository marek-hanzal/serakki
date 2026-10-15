import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn(
	"/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId")(
		createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn(
			"/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
		),
	);
});
