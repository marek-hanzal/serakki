import { match } from "ts-pattern";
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
				to: match(routeId)
					.with(
						"/my/studio/$projectId/editor/items/$itemUid/detail/",
						() =>
							"/my/studio/$projectId/editor/items/$itemUid/detail/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/editor/items/$itemUid/detail/",
						() =>
							"/editor-demo/studio/$projectId/editor/items/$itemUid/detail/$sectionId" as const,
					)
					.otherwise(
						() =>
							"/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId" as const,
					),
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
