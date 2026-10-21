import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidFormRouteFn } from "~/studio-entry/ui/createStudioProjectIdItemsItemUidFormRouteFn";
export const Route = createStudioProjectIdItemsItemUidFormRouteFn(
	"/my/studio/$projectId/items/$itemUid/form",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdItemsItemUidFormViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/items/$itemUid/form")(
		createStudioProjectIdItemsItemUidFormViewFn("/my/studio/$projectId/items/$itemUid/form"),
	);
});
