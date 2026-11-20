import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";
import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";

export const createStudioProjectIdProjectDetailSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/_app/studio/$projectId/project/detail/$sectionId"
		| "/studio-demo/studio/$projectId/project/detail/$sectionId"
	>,
) => {
	const Route = createFileRoute(routeId)({
		validateSearch: (
			search,
		): {
			readonly space?: string;
		} => ({
			space:
				typeof search.space === "string" && search.space.length > 0
					? search.space
					: undefined,
		}),
		beforeLoad: ({ params }) => {
			if (ProjectSectionIds.some((section) => section === params.sectionId)) return;
			throw Route.redirect({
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
