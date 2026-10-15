import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/editor/items/$itemUid/detail")({}).lazy(
	async () => {
		const { createStudioProjectIdEditorItemsItemUidDetailViewFn } = await import(
			"~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/editor/items/$itemUid/detail")(
			createStudioProjectIdEditorItemsItemUidDetailViewFn(
				"/my/studio/$projectId/editor/items/$itemUid/detail",
			),
		);
	},
);
