import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/"
		| "/my/studio/$projectId/project/"
		| "/studio-demo/studio/$projectId/project/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				from: routeId,
				to: "./detail/$sectionId",
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
	return Route;
};
