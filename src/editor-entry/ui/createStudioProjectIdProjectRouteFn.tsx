import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project"
		| "/my/studio/$projectId/project"
		| "/editor-demo/studio/$projectId/project",
) => {
	const Route = createFileRoute(routeId)({});
	return Route;
};
