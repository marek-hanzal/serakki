import { match } from "ts-pattern";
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
				to: match(routeId)
					.with(
						"/my/studio/$projectId/editor/",
						() => "/my/studio/$projectId/editor/items/list" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/editor/",
						() => "/editor-demo/studio/$projectId/editor/items/list" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/editor/items/list" as const),
				params,
				replace: true,
			});
		},
	});
	return Route;
};
