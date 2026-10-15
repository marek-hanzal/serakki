import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdSfxRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/sfx"
		| "/my/studio/$projectId/sfx"
		| "/editor-demo/studio/$projectId/sfx",
) => {
	const Route = createFileRoute(routeId)({});
	return Route;
};
