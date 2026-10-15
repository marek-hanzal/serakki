import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsListRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsListRouteFn";
export const Route = createStudioProjectIdEditorItemsListRouteFn(
	"/editor-demo/studio/$projectId/editor/items/list",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsListViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsListViewFn"
	);
	return createLazyRoute("/editor-demo/studio/$projectId/editor/items/list")(
		createStudioProjectIdEditorItemsListViewFn(
			"/editor-demo/studio/$projectId/editor/items/list",
		),
	);
});
