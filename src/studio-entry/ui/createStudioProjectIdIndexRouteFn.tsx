import { createFileRoute, createLazyRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/"
		| "/my/studio/$projectId/"
		| "/studio-demo/studio/$projectId/",
) => {
	const Route = createFileRoute(routeId)({}).lazy(async () => {
		const { StudioDashboard } = await import("~/authoring-shell/ui/StudioDashboard");
		return createLazyRoute(routeId)({
			component: StudioDashboard,
		});
	});
	return Route;
};
