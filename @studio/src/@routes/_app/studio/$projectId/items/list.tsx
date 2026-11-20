import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsListRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsListRouteFn";
export const Route = createStudioProjectIdItemsListRouteFn(
	"/_app/studio/$projectId/items/list",
).lazy(async () => {
	const { createStudioProjectIdItemsListViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdItemsListViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/items/list")(
		createStudioProjectIdItemsListViewFn("/_app/studio/$projectId/items/list"),
	);
});
