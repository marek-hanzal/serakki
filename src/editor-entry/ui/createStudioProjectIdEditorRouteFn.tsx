import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdEditorRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor"
		| "/my/studio/$projectId/editor"
		| "/editor-demo/studio/$projectId/editor",
) => {
	const Route = createFileRoute(routeId)({});
	return Route;
};
