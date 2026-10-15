import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdEditorItemsRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor/items"
		| "/my/studio/$projectId/editor/items"
		| "/editor-demo/studio/$projectId/editor/items",
) => {
	const Route = createFileRoute(routeId)({});
	return Route;
};
