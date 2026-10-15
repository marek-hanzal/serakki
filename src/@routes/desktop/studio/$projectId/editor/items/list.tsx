import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsListRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsListRouteFn";
export const Route = createStudioProjectIdEditorItemsListRouteFn(
	"/desktop/studio/$projectId/editor/items/list",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsListViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsListViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/editor/items/list")(
		createStudioProjectIdEditorItemsListViewFn("/desktop/studio/$projectId/editor/items/list"),
	);
});
