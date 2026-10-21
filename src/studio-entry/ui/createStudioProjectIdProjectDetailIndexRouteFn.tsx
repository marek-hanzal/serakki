import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectDetailIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/detail/"
		| "/my/studio/$projectId/project/detail/"
		| "/studio-demo/studio/$projectId/project/detail/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				from: routeId,
				to: "./$sectionId",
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
