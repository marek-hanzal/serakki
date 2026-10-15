import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdEditorItemsListRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsListRouteFn";
export const Route = createStudioProjectIdEditorItemsListRouteFn(
	"/my/studio/$projectId/editor/items/list",
).lazy(async () => {
	const { createStudioProjectIdEditorItemsListViewFn } = await import(
		"~/editor-entry/ui/createStudioProjectIdEditorItemsListViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/editor/items/list")(
		createStudioProjectIdEditorItemsListViewFn("/my/studio/$projectId/editor/items/list"),
	);
});
