import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidFormRouteFn } from "~/studio-entry/ui/createStudioProjectIdItemsItemUidFormRouteFn";
export const Route = createStudioProjectIdItemsItemUidFormRouteFn(
	"/studio-demo/studio/$projectId/items/$itemUid/form",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdItemsItemUidFormViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/items/$itemUid/form")(
		createStudioProjectIdItemsItemUidFormViewFn(
			"/studio-demo/studio/$projectId/items/$itemUid/form",
		),
	);
});
