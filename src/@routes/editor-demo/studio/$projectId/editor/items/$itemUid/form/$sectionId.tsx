import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsItemUidFormSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidFormSectionIdRouteFn";
export const Route = createStudioProjectIdEditorItemsItemUidFormSectionIdRouteFn(
	"/editor-demo/studio/$projectId/editor/items/$itemUid/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsItemUidFormSectionIdViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidFormSectionIdViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/editor/items/$itemUid/form/$sectionId")(
		createStudioProjectIdEditorItemsItemUidFormSectionIdViewFn(
			"/editor-demo/studio/$projectId/editor/items/$itemUid/form/$sectionId",
		),
	);
});
