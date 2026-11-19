import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, createLazyRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdIndexRouteFn = (
	routeId: StudioFileRouteId<"/desktop/studio/$projectId/" | "/studio-demo/studio/$projectId/">,
) => {
	const Route = createFileRoute(routeId)({}).lazy(async () => {
		const { StudioDashboard } = await import("~studio/authoring-shell/ui/StudioDashboard");
		return createLazyRoute(routeId)({
			component: StudioDashboard,
		});
	});
	return Route;
};
