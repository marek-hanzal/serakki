import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsListRouteFn } from "~/studio-entry/ui/createStudioProjectIdItemsListRouteFn";
export const Route = createStudioProjectIdItemsListRouteFn(
	"/studio-demo/studio/$projectId/items/list",
).lazy(async () => {
	const { createStudioProjectIdItemsListViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdItemsListViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/items/list")(
		createStudioProjectIdItemsListViewFn("/studio-demo/studio/$projectId/items/list"),
	);
});
