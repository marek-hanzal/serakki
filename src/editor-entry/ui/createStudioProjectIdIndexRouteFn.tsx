import { match } from "ts-pattern";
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
				to: match(routeId)
					.with(
						"/my/studio/$projectId/",
						() => "/my/studio/$projectId/editor/items/list" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/",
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
