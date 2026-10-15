import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdProjectFormIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/form/"
		| "/my/studio/$projectId/project/form/"
		| "/editor-demo/studio/$projectId/project/form/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/project/form/",
						() => "/my/studio/$projectId/project/form/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/project/form/",
						() => "/editor-demo/studio/$projectId/project/form/$sectionId" as const,
					)
					.otherwise(() => "/desktop/studio/$projectId/project/form/$sectionId" as const),
				params: {
					...params,
					sectionId: "general",
				},
				search,
				replace: true,
			});
		},
	});
	return Route;
};
