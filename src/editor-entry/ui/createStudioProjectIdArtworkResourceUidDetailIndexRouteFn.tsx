import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdArtworkResourceUidDetailIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/artwork/$resourceUid/detail/"
		| "/my/studio/$projectId/artwork/$resourceUid/detail/"
		| "/editor-demo/studio/$projectId/artwork/$resourceUid/detail/",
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
