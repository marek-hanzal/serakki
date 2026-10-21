import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdImagesResourceUidDetailIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/images/$resourceUid/detail/"
		| "/my/studio/$projectId/images/$resourceUid/detail/"
		| "/studio-demo/studio/$projectId/images/$resourceUid/detail/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			throw redirect({
				from: routeId,
				to: "./overview",
				params,
				search,
				replace: true,
			});
		},
	});
	return Route;
};
