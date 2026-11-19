import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProjectSectionIds } from "~studio/project-authoring/constant/ProjectSectionIds";

export const createStudioProjectIdProjectDetailSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/project/detail/$sectionId"
		| "/studio-demo/studio/$projectId/project/detail/$sectionId"
	>,
) => {
	return createFileRoute(routeId)({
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
			throw redirect({
				to: routeId,
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
};
