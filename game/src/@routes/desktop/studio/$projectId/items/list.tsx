import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsListRouteFn } from "~/studio-entry/ui/createStudioProjectIdItemsListRouteFn";
export const Route = createStudioProjectIdItemsListRouteFn(
	"/desktop/studio/$projectId/items/list",
).lazy(async () => {
	const { createStudioProjectIdItemsListViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdItemsListViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/items/list")(
		createStudioProjectIdItemsListViewFn("/desktop/studio/$projectId/items/list"),
	);
});
