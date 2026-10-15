import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdMcpRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/mcp"
		| "/my/studio/$projectId/mcp"
		| "/editor-demo/studio/$projectId/mcp",
) => {
	const Route = createFileRoute(routeId)({});
	return Route;
};
