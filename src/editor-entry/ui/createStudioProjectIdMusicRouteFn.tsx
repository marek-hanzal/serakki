import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdMusicRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/music"
		| "/my/studio/$projectId/music"
		| "/editor-demo/studio/$projectId/music",
) => {
	const Route = createFileRoute(routeId)({});
	return Route;
};
