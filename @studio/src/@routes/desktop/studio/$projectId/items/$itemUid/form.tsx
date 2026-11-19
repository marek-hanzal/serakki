import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidFormRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidFormRouteFn";
export const Route = createStudioProjectIdItemsItemUidFormRouteFn(
	"/desktop/studio/$projectId/items/$itemUid/form",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidFormViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdItemsItemUidFormViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/items/$itemUid/form")(
		createStudioProjectIdItemsItemUidFormViewFn(
			"/desktop/studio/$projectId/items/$itemUid/form",
		),
	);
});
