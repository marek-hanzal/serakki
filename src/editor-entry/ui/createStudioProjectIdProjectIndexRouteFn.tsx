import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/"
		| "/my/studio/$projectId/project/"
		| "/editor-demo/studio/$projectId/project/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/project/",
						() => "/my/studio/$projectId/project/detail/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/project/",
						() => "/editor-demo/studio/$projectId/project/detail/$sectionId" as const,
					)
					.otherwise(
						() => "/desktop/studio/$projectId/project/detail/$sectionId" as const,
					),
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
