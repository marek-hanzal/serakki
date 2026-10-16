import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/"
		| "/my/studio/$projectId/"
		| "/editor-demo/studio/$projectId/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				from: routeId,
				to: "./editor/items/list",
				params,
				replace: true,
			});
		},
	});
	return Route;
};
