import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn(
	"/my/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/editor/items/$itemUid/detail/$sectionId")(
		createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn(
			"/my/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
		),
	);
});
