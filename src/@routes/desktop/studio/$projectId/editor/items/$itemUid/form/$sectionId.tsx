import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsItemUidFormSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidFormSectionIdRouteFn";
export const Route = createStudioProjectIdEditorItemsItemUidFormSectionIdRouteFn(
	"/desktop/studio/$projectId/editor/items/$itemUid/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsItemUidFormSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidFormSectionIdViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/editor/items/$itemUid/form/$sectionId")(
		createStudioProjectIdEditorItemsItemUidFormSectionIdViewFn(
			"/desktop/studio/$projectId/editor/items/$itemUid/form/$sectionId",
		),
	);
});
