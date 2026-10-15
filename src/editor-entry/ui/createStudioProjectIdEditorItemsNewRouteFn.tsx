import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdEditorItemsNewRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor/items/new"
		| "/my/studio/$projectId/editor/items/new"
		| "/editor-demo/studio/$projectId/editor/items/new",
) => {
	const Route = createFileRoute(routeId)({});
	return Route;
};
