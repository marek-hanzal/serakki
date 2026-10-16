import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdEditorItemsItemUidDetailIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor/items/$itemUid/detail/"
		| "/my/studio/$projectId/editor/items/$itemUid/detail/"
		| "/editor-demo/studio/$projectId/editor/items/$itemUid/detail/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				from: routeId,
				to: "./$sectionId",
				params: {
					...params,
					sectionId: "identity",
				},
				replace: true,
			});
		},
	});
	return Route;
};
