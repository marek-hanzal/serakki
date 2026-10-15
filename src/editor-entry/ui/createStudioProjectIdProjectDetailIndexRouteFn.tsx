import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectDetailIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/detail/"
		| "/my/studio/$projectId/project/detail/"
		| "/editor-demo/studio/$projectId/project/detail/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/project/detail/",
						() => "/my/studio/$projectId/project/detail/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/project/detail/",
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
