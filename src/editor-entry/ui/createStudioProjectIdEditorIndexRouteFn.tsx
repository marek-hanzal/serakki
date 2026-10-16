import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdEditorIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor/"
		| "/my/studio/$projectId/editor/"
		| "/editor-demo/studio/$projectId/editor/",
) => {
	const Route = createFileRoute(routeId)({
		loader: ({ params }) => {
			throw redirect({
				from: routeId,
				to: "./items/list",
				params,
				replace: true,
			});
		},
	});
	return Route;
};
