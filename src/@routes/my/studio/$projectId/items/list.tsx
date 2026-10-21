import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsListRouteFn } from "~/studio-entry/ui/createStudioProjectIdItemsListRouteFn";
export const Route = createStudioProjectIdItemsListRouteFn("/my/studio/$projectId/items/list").lazy(
	async () => {
		const { createStudioProjectIdItemsListViewFn } = await import(
			"~/studio-entry/ui/createStudioProjectIdItemsListViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/items/list")(
			createStudioProjectIdItemsListViewFn("/my/studio/$projectId/items/list"),
		);
	},
);
