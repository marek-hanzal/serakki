import { createFileRoute, createLazyRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/items/list")({}).lazy(async () => {
	const { List } = await import("~studio/item-authoring/ui/List");
	return createLazyRoute("/_app/studio/$projectId/items/list")({
		component: List,
	});
});
