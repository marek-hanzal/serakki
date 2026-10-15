import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsItemUidFormRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidFormRouteFn";
export const Route = createStudioProjectIdEditorItemsItemUidFormRouteFn(
	"/desktop/studio/$projectId/editor/items/$itemUid/form",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsItemUidFormViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidFormViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/editor/items/$itemUid/form")(
		createStudioProjectIdEditorItemsItemUidFormViewFn(
			"/desktop/studio/$projectId/editor/items/$itemUid/form",
		),
	);
});
